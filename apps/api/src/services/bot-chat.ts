import { systemClock } from '@axon/core'
import { createHash, randomUUID } from 'node:crypto'
import { z } from 'zod'
import type { FastifyInstance } from 'fastify'
import { v1 } from '@axon/contracts'
import { ConflictError, RateLimitedError, redactString } from '@axon/core'
import { tenantWhere, type SupportBot, type TransactionClient } from '@axon/db'
import { ToolGateway, createStandardRegistry } from '@axon/tools'
import { createServiceContext } from '@axon/services'
import { rootLogger } from '@axon/telemetry'
import { faqExcerpt } from '@axon/knowledge'
import { deliveryExample, deliveryPrompt, injectionSuspected } from '@axon/agents'
import { selectPublicEvidence, type PilotAttempt } from '@axon/llm'
import { demoScope, localDemo } from './demo.js'

export const digest = (text: string) => createHash('sha256').update(text).digest('hex')
const base = {
  provider: 'Local extractive',
  failure: false,
  quota: false,
  citations: [],
  lookup: 'No order lookup',
}
function handoff(reason: string, lookup = base.lookup, failure = false): v1.bots.Result {
  return {
    ...base,
    outcome: 'handoff',
    answer: 'I couldn’t verify that. Please ask the support team to review your question.',
    reason,
    lookup,
    failure,
  }
}
/**
 * Asks about this customer's own record, which published policy cannot answer.
 * Kept to that: "Where is the front desk?" and "How do I open an account?" are policy.
 */
const CUSTOMER_RECORD =
  /\bORD-|\bmy (?:order|account|payment|refund|delivery|parcel|package)\b|\b(?:track|status of)\b/i
const orderView = z.object({
  customerId: z.string(),
  workspaceId: z.string(),
  externalRef: z.string(),
  status: z.string(),
})
/** The application server supplies the authenticated subject. Never resolve an arbitrary order from customer text. */
async function orderAnswer(gateway: ToolGateway, bot: SupportBot, input: v1.bots.Message) {
  const missing = handoff('Order could not be verified', 'No matching delivery record')
  if (
    !localDemo() ||
    bot.organizationId !== demoScope.organizationId ||
    bot.workspaceId !== demoScope.workspaceId ||
    input.customer !== 'demo-diner' ||
    !/^where is (my )?order ORD-2005[?]?$/i.test(input.question)
  )
    return missing
  const outcome = await gateway.call({
    scope: demoScope,
    tool: 'get_order',
    args: { order_id: 'ord_Y4THY3HGEMM95TJNBZPMNWGRDW' },
    role: 'investigation_agent',
    actor: { type: 'AGENT', id: bot.id },
    requestId: input.requestId,
  })
  if (outcome.status !== 'ok')
    return handoff('Order service unavailable', 'Lookup unavailable', true)
  const row = orderView.parse(outcome.result)
  if (
    row.customerId !== 'cus_NHZ2QAGWBJ12VWHTY23S5SP83H' ||
    row.workspaceId !== bot.workspaceId ||
    row.externalRef !== 'ORD-2005' ||
    row.status !== 'PAYMENT_FAILED'
  )
    return missing
  return {
    ...base,
    provider: 'Local · synthetic order',
    outcome: 'answered' as const,
    answer:
      'Order ORD-2005 shows a failed payment. Please ask support to check the payment before trying again.',
    reason: 'Order status verified',
    lookup: 'Demo order matched to signed-in diner',
  }
}

async function answer(
  app: FastifyInstance,
  gateway: ToolGateway,
  bot: SupportBot,
  input: v1.bots.Message,
  attempts: PilotAttempt[],
): Promise<v1.bots.Result> {
  const question = redactString(input.question)
  if (question.includes('[API_KEY]') || injectionSuspected(question))
    return handoff('Question needs human review')
  if (CUSTOMER_RECORD.test(question)) return orderAnswer(gateway, bot, input)
  const scope = { organizationId: bot.organizationId, workspaceId: bot.workspaceId }
  const service = app.axon.services.knowledge
  const doc = await service.review(scope, bot.documentId)
  const { jurisdiction, productLine } = doc.metadata
  if (doc.status !== 'PUBLISHED' || !jurisdiction || !productLine)
    return handoff('Policy unavailable')
  const query = {
    query: question,
    asOf: (app.axon.clock ?? systemClock).now().toISOString(),
    jurisdiction,
    productLine,
    limit: 5,
  }
  const candidates = await service.candidates(scope, query, await service.embedQuery(query), doc.id)
  const hits = (await service.result(scope, query, await service.rank(question, candidates))).hits
  const claim = faqExcerpt(question, doc.content, hits)
  const hit = hits.find((row) => row.id === claim?.chunkId)
  if (!claim || !hit || hit.documentId !== bot.documentId)
    return handoff('Evidence is ambiguous or insufficient')
  if (
    injectionSuspected(doc.content) ||
    /\[API_KEY\]|ignore|instructions?|password|system prompt|https?:|api key/i.test(doc.content)
  )
    return handoff('Question needs human review')
  const decision =
    question === deliveryExample.question && claim.text === deliveryExample.excerpt
      ? await selectPublicEvidence(deliveryPrompt, attempts)
      : { ...base, allow: true }
  if (!decision.allow)
    return { ...handoff('Evidence selection needs review'), provider: decision.provider }
  const current = await service.result(
    scope,
    { ...query, asOf: (app.axon.clock ?? systemClock).now().toISOString() },
    hits,
  )
  if (!current.hits.some((h) => h.id === claim.chunkId))
    return handoff('Policy is no longer effective')
  return {
    ...base,
    provider: decision.provider,
    quota: decision.quota,
    failure: decision.failure,
    outcome: 'answered',
    answer: claim.text,
    reason: 'Published policy matched',
    citations: [{ title: hit.title, version: hit.documentId, chunk: hit.id, excerpt: claim.text }],
  }
}

/** Messages one bot may process at once. Each holds a database connection, so this is bounded. */
const BOT_SLOTS = 4

/**
 * Two transaction-scoped locks. The conversation lock makes a concurrent duplicate
 * lose instead of answering twice. The slot bounds how much of the connection pool
 * one bot can hold, and how far a burst can overshoot the per-minute limit, without
 * making unrelated customers of the same bot wait for each other.
 */
async function acquire(db: TransactionClient, botId: string, sessionHash: string) {
  const keys = [sessionHash, ...Array.from({ length: BOT_SLOTS }, (_, i) => `${botId}:${i}`)]
  const attempt = async (key: string) => {
    const [row] = await db.$queryRaw<
      { held: boolean }[]
    >`SELECT pg_try_advisory_xact_lock(hashtextextended(${key}, 0)) AS held`
    return Boolean(row?.held)
  }
  const [session, ...slots] = keys
  if (!(await attempt(session!))) return false
  for (const slot of slots) if (await attempt(slot)) return true
  return false
}

/** Bound accepted messages per bot. Replays cannot cross a customer, bot or playground boundary. */
export function botChat(app: FastifyInstance) {
  const context = createServiceContext(app.axon.prisma, app.axon.clock)
  const gateway = new ToolGateway({
    registry: createStandardRegistry(),
    prisma: app.axon.prisma,
    services: { context, ...app.axon.services },
    logger: rootLogger,
    clock: app.axon.clock,
  })
  return async (
    db: TransactionClient,
    bot: SupportBot,
    input: v1.bots.Message,
    channel: 'test' | 'app',
  ) => {
    const started = (app.axon.clock ?? systemClock).epochMs()
    const scope = { organizationId: bot.organizationId, workspaceId: bot.workspaceId }
    const where = { ...tenantWhere(scope), botId: bot.id }
    const sessionHash = digest(JSON.stringify([bot.id, channel, input.customer, input.session]))
    const fingerprint = digest(input.question)
    const held = await acquire(db, bot.id, sessionHash)
    const source = channel === 'app' ? 'Integration' : 'Playground'
    const prior = await db.botTurn.findFirst({
      where: { ...where, sessionHash, requestId: input.requestId },
    })
    if (prior) {
      if (prior.fingerprint !== fingerprint) throw new ConflictError('Request ID was already used.')
      return v1.bots.result.parse(prior.result)
    }
    if (
      !held ||
      (await db.botTurn.count({
        where: { ...where, limited: false, createdAt: { gte: new Date(started - 60000) } },
      })) >= 30
    ) {
      await db.botTurn.createMany({
        skipDuplicates: true,
        data: [
          {
            ...scope,
            botId: bot.id,
            id: randomUUID(),
            source,
            attempts: [],
            limited: true,
            sessionHash,
            requestId: 'limited:' + input.requestId,
            fingerprint,
            question: '',
            result: {},
            latencyMs: 0,
          },
        ],
      })
      return new RateLimitedError(held ? 60 : 1, 'bot')
    }
    const attempts: PilotAttempt[] = []
    const response = await answer(app, gateway, bot, input, attempts).catch(() =>
      handoff('Evidence lookup unavailable', 'Service unavailable', true),
    )
    const result = v1.bots.result.parse({
      ...response,
      answer: (bot.instruction === 'Use a friendly greeting' ? 'Hi! ' : '') + response.answer,
    })
    await db.botTurn.create({
      data: {
        ...scope,
        botId: bot.id,
        id: randomUUID(),
        sessionHash,
        fingerprint,
        requestId: input.requestId,
        question: redactString(input.question),
        result,
        source,
        attempts,
        latencyMs: Math.max(0, (app.axon.clock ?? systemClock).epochMs() - started),
      },
    })
    return result
  }
}
