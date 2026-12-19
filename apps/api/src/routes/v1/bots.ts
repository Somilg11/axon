import { activityRows, activityWindow, botActivity } from '../../services/bot-activity.js'
import { botOverview } from '../../services/bot-overview.js'
import { usageReport } from '../../services/bot-usage.js'
import { verifyPassword } from '@axon/crypto'
import { systemClock } from '@axon/core'
import { randomUUID, randomBytes } from 'node:crypto'
import type { FastifyPluginAsync, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { v1 } from '@axon/contracts'
import {
  appendAudit,
  currentClient,
  withTenant,
  withApiKeyScope,
  tenantWhere,
  type SupportBot,
} from '@axon/db'
import { ForbiddenError, UnauthenticatedError, ValidationError, NotFoundError } from '@axon/core'
import { requireWorkspace } from '@axon/services'
import { botChat, digest } from '../../services/bot-chat.js'
import { scoped } from './helpers.js'

const schema = v1.bots
const admin = { permission: 'workspace:write' as const }
function scope(request: FastifyRequest) {
  const workspaceId = requireWorkspace(request.tenant)
  const target = { workspaceId, organizationId: request.tenant.organizationId }
  if (request.auth.actorType !== 'USER')
    throw new ForbiddenError('Sign in as a workspace administrator.')
  request.authorizeResource('write', { ...target, type: 'workspace', id: workspaceId })
  request.authorizeResource('read', { ...target, type: 'knowledge', id: workspaceId })
  return target
}
function view(bot: SupportBot) {
  return schema.bot.parse({
    id: bot.id,
    name: bot.name,
    instruction: bot.instruction,
    documentId: bot.documentId,
    prefix: bot.prefix,
    revoked: !!bot.revokedAt,
  })
}
const param = z.object({ id: z.string().uuid() })
/** Integration bearer tokens authorize only chat. Operator sessions use the workspace gate. */
export const botRoutes: FastifyPluginAsync = async (app) => {
  const chat = botChat(app)
  const prisma = app.axon.prisma
  async function find(request: FastifyRequest) {
    const where = { ...tenantWhere(scope(request)), ...param.parse(request.params) }
    const bot = await currentClient(prisma).supportBot.findFirst({ where })
    if (!bot) throw new NotFoundError('Bot')
    return bot
  }
  async function audit(request: FastifyRequest, id: string, action: string) {
    await appendAudit(currentClient(prisma), {
      ...scope(request),
      actorType: 'USER',
      actorId: request.auth.actorId,
      action,
      targetType: 'bot',
      targetId: id,
      requestId: request.requestId,
    })
  }
  app.get(
    '/bots',
    { config: admin },
    scoped(async (request) => ({
      data: (
        await currentClient(prisma).supportBot.findMany({
          where: tenantWhere(scope(request)),
          orderBy: { createdAt: 'desc' },
        })
      ).map(view),
    })),
  )
  for (const path of ['/bots', '/bots/:id'])
    app.post(
      path,
      { config: admin },
      scoped(async (request) => {
        const target = scope(request)
        const data = schema.setup.parse(request.body)
        const doc = await app.axon.services.knowledge.review(target, data.documentId)
        if (
          doc.status !== 'PUBLISHED' ||
          !doc.chunkCount ||
          !doc.metadata.productLine ||
          !doc.metadata.jurisdiction
        )
          throw new ValidationError('Choose an indexed published version.')
        const db = currentClient(prisma)
        const prior = path === '/bots' ? null : await find(request)
        const row = prior
          ? await db.supportBot.update({ where: { id: prior.id, ...tenantWhere(target) }, data })
          : await db.supportBot.create({ data: { id: randomUUID(), ...target, ...data } })
        await audit(request, row.id, prior ? 'bot.edited' : 'bot.created')
        return view(row)
      }),
    )
  app.post(
    '/bots/:id/key',
    { config: { ...admin, rateLimit: { max: 8, timeWindow: '1 minute' } } },
    scoped(async (request, reply) => {
      const bot = await find(request)
      const { action, password } = schema.keyAction.parse(request.body)
      const user = await prisma.user.findUnique({
        where: { id: request.auth.actorId },
        select: { passwordHash: true },
      })
      if (!user?.passwordHash || !(await verifyPassword(user.passwordHash, password)))
        throw new ForbiddenError('Confirm your current account password.')
      const key = action === 'rotate' ? 'axb_' + randomBytes(32).toString('base64url') : null
      await currentClient(prisma).supportBot.update({
        where: { id: bot.id, ...tenantWhere(request.tenant) },
        data: {
          tokenHash: key ? digest(key) : null,
          prefix: key?.slice(0, 12) ?? null,
          revokedAt: key ? null : (app.axon.clock ?? systemClock).now(),
        },
      })
      await audit(request, bot.id, 'bot.key.' + action)
      reply.header('cache-control', 'no-store')
      return { key }
    }),
  )
  const complete = (value: Awaited<ReturnType<typeof chat>>) => {
    if (value instanceof Error) throw value
    return value
  }
  app.get(
    '/bots/activity',
    { config: admin },
    scoped(async (request, reply) => {
      reply.header('cache-control', 'no-store')
      const target = scope(request)
      const { days } = schema.activityQuery.parse(request.query)
      return botActivity(currentClient(prisma), target, (app.axon.clock ?? systemClock).now(), days)
    }),
  )
  app.get(
    '/bots/overview',
    { config: admin },
    scoped(async (request) => {
      const target = scope(request)
      const { days } = schema.overviewQuery.parse(request.query)
      return botOverview(currentClient(prisma), target, (app.axon.clock ?? systemClock).now(), days)
    }),
  )
  app.get(
    '/bots/usage',
    { config: admin },
    scoped(async (request) => {
      const { days } = schema.days.parse(request.query)
      return usageReport(
        currentClient(prisma),
        scope(request),
        new Date((app.axon.clock ?? systemClock).epochMs() - days * 86400000),
      )
    }),
  )
  app.post('/bots/:id/test', { config: admin }, async (request) =>
    withTenant(
      prisma,
      scope(request),
      async (db) =>
        chat(
          db,
          await find(request),
          { ...schema.message.parse(request.body), customer: 'demo-diner' },
          'test',
        ),
      { timeoutMs: 30000 },
    ).then(complete),
  )
  app.get(
    '/bots/:id/analytics',
    { config: admin },
    scoped(async (request, reply) => {
      const bot = await find(request)
      const { days } = schema.analyticsQuery.parse(request.query)
      const { from, through } = activityWindow((app.axon.clock ?? systemClock).now(), days)
      const db = currentClient(prisma)
      const target = { organizationId: bot.organizationId, workspaceId: bot.workspaceId }
      const [daily, usage, timings] = await Promise.all([
        activityRows(db, target, from, through, bot.id),
        usageReport(db, target, from, through, bot.id),
        db.$queryRaw<
          { median: number | null }[]
        >`SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY "latencyMs") AS median FROM bot_turns WHERE "organizationId"=${bot.organizationId} AND "workspaceId"=${bot.workspaceId} AND "botId"=${bot.id} AND NOT limited AND "createdAt">=${from} AND "createdAt"<${through}`,
      ])
      reply.header('cache-control', 'no-store')
      return schema.analytics.parse({
        botId: bot.id,
        from: from.toISOString(),
        through: through.toISOString(),
        timezone: 'UTC',
        daily,
        usage,
        median: timings[0]?.median ?? null,
      })
    }),
  )
  app.get(
    '/bots/:id/report',
    { config: admin },
    scoped(async (request) => {
      const bot = await find(request)
      const { days, window } = schema.reportQuery.parse(request.query)
      const now = (app.axon.clock ?? systemClock).now()
      const utc = activityWindow(now, days)
      const since = window === 'utc' ? utc.from : new Date(now.getTime() - days * 86400000)
      const until = window === 'utc' ? utc.through : new Date('9999-12-31T00:00:00.000Z')
      const db = currentClient(prisma)
      const { organizationId, workspaceId } = bot
      const [stats] = await db.$queryRaw<
        {
          messages: number
          answered: number
          failures: number
          quota: number
          median: number | null
        }[]
      >`
 SELECT count(*)::int AS messages, (count(*) FILTER (WHERE result->>'outcome'='answered'))::int AS answered,
 (count(*) FILTER (WHERE result->>'failure'='true'))::int AS failures,
 (count(*) FILTER (WHERE result->>'quota'='true'))::int AS quota,
 percentile_cont(0.5) WITHIN GROUP (ORDER BY "latencyMs") AS median
 FROM bot_turns WHERE NOT limited AND "organizationId"=${organizationId} AND "workspaceId"=${workspaceId} AND "botId"=${bot.id} AND "createdAt">=${since} AND "createdAt"<${until}`
      const rows = await db.botTurn.findMany({
        where: {
          ...tenantWhere(request.tenant),
          botId: bot.id,
          limited: false,
          createdAt: { gte: since, lt: until },
        },
        orderBy: { createdAt: 'desc' },
        take: 50,
      })
      return schema.report.parse({
        ...stats,
        handoffs: stats!.messages - stats!.answered,
        recent: rows.map((row) => ({
          id: row.id,
          session: row.sessionHash,
          source: row.source ?? 'Legacy',
          attempts: row.attempts,
          at: row.createdAt.toISOString(),
          question: row.question,
          result: row.result,
        })),
      })
    }),
  )
  app.post(
    '/chat',
    { bodyLimit: 4096, config: { public: true, cors: false } },
    async (request, reply) => {
      reply.header('cache-control', 'no-store')
      const token = /^Bearer (axb_[A-Za-z0-9_-]{43})$/.exec(
        request.headers.authorization ?? '',
      )?.[1]
      if (
        !token ||
        request.headers.origin ||
        request.headers.cookie ||
        request.headers['x-axon-workspace']
      )
        throw new UnauthenticatedError('Server bearer key required.')
      const tokenHash = digest(token)
      const owner = await withApiKeyScope(prisma, tokenHash, (db) =>
        db.supportBot.findFirst({
          where: { tokenHash, revokedAt: null },
          select: { organizationId: true, workspaceId: true, id: true },
        }),
      )
      if (!owner) throw new UnauthenticatedError('Invalid integration key.')
      const input = schema.chat.parse(request.body)
      return withTenant(
        prisma,
        owner,
        async (db) => {
          const bot = await db.supportBot.findFirst({
            where: { ...tenantWhere(owner), id: owner.id, tokenHash, revokedAt: null },
          })
          if (!bot) throw new UnauthenticatedError('Invalid integration key.')
          return chat(db, bot, input, 'app')
        },
        { timeoutMs: 30000 },
      ).then(complete)
    },
  )
}
