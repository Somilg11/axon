import { DependencyTimeoutError } from '@axon/core'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { KnowledgeModels } from '@axon/knowledge'
import {
  createHarness,
  hasDatabase,
  idempotencyKey,
  createConversationRow,
  type TestHarness,
} from './harness.js'

// Controlled inference proves isolation, dates, persistence, and rank fusion. It does not measure live model quality.
const models: KnowledgeModels = {
  embeddingModel: 'test-384',
  embed: async (texts) =>
    texts.map((text) => {
      if (text === 'timeout') throw new DependencyTimeoutError('retrieval', 12000)
      const vector = Array<number>(384).fill(0)
      vector[/subscription/i.test(text) ? 1 : 0] = 1
      return vector
    }),
  rerank: async (query, passages) =>
    passages.map((text) =>
      /unanswerable/i.test(query)
        ? 0.01
        : /refund|money back|ERR_504/i.test(query) && /refund|ERR_504/i.test(text)
          ? 0.95
          : 0.1,
    ),
}
const source = (
  sourceRef: string,
  content: string,
  from = '2026-01-01T00:00:00.000Z',
  to: string | null = null,
) => ({
  title: sourceRef,
  sourceRef,
  content,
  effectiveFrom: from,
  effectiveTo: to,
  metadata: { docType: 'policy', jurisdiction: 'IN', productLine: 'store' },
})

describe.skipIf(!hasDatabase)('knowledge lifecycle and trace boundaries', () => {
  let a: TestHarness
  let b: TestHarness
  beforeAll(async () => {
    a = await createHarness(
      [
        { key: 'owner', role: 'ORG_OWNER', workspaceId: null },
        { key: 'viewer', role: 'VIEWER' },
      ],
      undefined,
      models,
    )
    b = await createHarness(undefined, undefined, models)
    await publish(a, source('trace-policy', 'Refund requests within 30 days.'))
  })
  afterAll(async () => {
    await a?.close()
    await b?.close()
  })
  async function publish(h: TestHarness, payload: ReturnType<typeof source>, extraHeaders = {}) {
    const response = await h.app.inject({
      method: 'POST',
      url: '/v1/knowledge',
      headers: { ...h.headers, 'idempotency-key': idempotencyKey(), ...extraHeaders },
      payload,
    })
    if (response.statusCode !== 201) return response
    const published = await transition(h, response.json().id, { action: 'publish' }, extraHeaders)
    expect(published.statusCode, published.body).toBe(200)
    return response
  }
  async function transition(
    h: TestHarness,
    id: string,
    payload: Record<string, string>,
    extraHeaders = {},
  ) {
    return h.app.inject({
      method: 'POST',
      url: `/v1/knowledge/${id}/transitions`,
      headers: { ...h.headers, 'idempotency-key': idempotencyKey(), ...extraHeaders },
      payload,
    })
  }
  async function search(h: TestHarness, query: string, overrides = {}, headers = h.headers) {
    return h.app.inject({
      method: 'POST',
      url: '/v1/knowledge/search',
      headers,
      payload: {
        query,
        asOf: '2026-02-01T00:00:00.000Z',
        jurisdiction: 'IN',
        productLine: 'store',
        ...overrides,
      },
    })
  }

  it('keeps drafts out of retrieval and reviews the immutable source before publication', async () => {
    const data = {
      ...source('review-draft', 'Subscription coverage applies for 7 days.'),
      metadata: { docType: 'policy', jurisdiction: 'IN', productLine: 'review' },
    }
    const created = await a.app.inject({
      method: 'POST',
      url: '/v1/knowledge',
      headers: { ...a.headers, 'idempotency-key': idempotencyKey() },
      payload: data,
    })
    expect(created.statusCode, created.body).toBe(201)
    expect(created.json().status).toBe('DRAFT')
    expect((await search(a, 'coverage', { productLine: 'review' })).json().hits).toEqual([])
    const id = created.json().id
    const reviewed = await a.app.inject({
      method: 'GET',
      url: `/v1/knowledge/${id}`,
      headers: a.headers,
    })
    expect(reviewed.json().content).toBe(data.content)
    expect((await transition(a, id, { action: 'publish' }, a.as('viewer'))).statusCode).toBe(403)
    expect((await transition(b, id, { action: 'publish' })).statusCode).toBe(404)
    expect((await transition(a, id, { action: 'publish' })).statusCode).toBe(200)
    expect((await search(a, 'coverage', { productLine: 'review' })).json().hits).toHaveLength(1)
    expect((await transition(a, id, { action: 'archive' })).statusCode).toBe(200)
    expect((await search(a, 'coverage', { productLine: 'review' })).json().hits).toEqual([])
    expect((await transition(a, id, { action: 'publish' })).statusCode).toBe(409)
  })
  it('rejects conflicting authority and supersedes atomically at the policy boundary', async () => {
    const ingest = async (ref: string, days: number, from: string) => {
      const response = await a.app.inject({
        method: 'POST',
        url: '/v1/knowledge',
        headers: { ...a.headers, 'idempotency-key': idempotencyKey() },
        payload: {
          ...source(
            ref,
            `Refunds apply.\n\`\`\`axon-constraints\n{"refund_window_days":${days}}\n\`\`\``,
            from,
          ),
          metadata: { docType: 'policy', jurisdiction: 'IN', productLine: 'lifecycle' },
        },
      })
      expect(response.statusCode, response.body).toBe(201)
      return response.json().id as string
    }
    const old = await ingest('lifecycle-old', 30, '2026-01-01T00:00:00.000Z')
    expect((await transition(a, old, { action: 'publish' })).statusCode).toBe(200)
    const next = await ingest('lifecycle-next', 14, '2026-03-01T00:00:00.000Z')
    expect((await transition(a, next, { action: 'publish' })).statusCode).toBe(409)
    expect((await transition(a, next, { action: 'publish', supersedesId: old })).statusCode).toBe(
      200,
    )
    const before = (
      await search(a, 'refund', { productLine: 'lifecycle', asOf: '2026-02-28T23:59:59.999Z' })
    ).json()
    expect(before.hits[0].documentId).toBe(old)
    expect(before.hits[0].constraints.refund_window_days).toBe(30)
    const after = (
      await search(a, 'refund', { productLine: 'lifecycle', asOf: '2026-03-01T00:00:00.000Z' })
    ).json()
    expect(after.hits[0].documentId).toBe(next)
    expect(after.hits[0].constraints.refund_window_days).toBe(14)
    const conflicting = await ingest('lifecycle-blocker', 14, '2026-04-01T00:00:00.000Z')
    expect((await transition(a, conflicting, { action: 'publish' })).statusCode).toBe(200)
    const failed = await ingest('lifecycle-failed', 7, '2026-05-01T00:00:00.000Z')
    expect(
      (await transition(a, failed, { action: 'publish', supersedesId: next })).statusCode,
    ).toBe(409)
    const unchanged = await a.prisma.knowledgeDocument.findUniqueOrThrow({ where: { id: next } })
    expect(unchanged.effectiveTo).toBeNull()
    expect(
      await a.prisma.auditLog.count({
        where: {
          organizationId: a.organizationId,
          action: 'knowledge.document_superseded',
          targetId: next,
        },
      }),
    ).toBe(0)
  })
  it('serializes concurrent publications so only one conflicting draft becomes authoritative', async () => {
    const drafts = await Promise.all(
      [7, 14].map(async (days) => {
        const response = await a.app.inject({
          method: 'POST',
          url: '/v1/knowledge',
          headers: { ...a.headers, 'idempotency-key': idempotencyKey() },
          payload: {
            ...source(
              `concurrent-${days}`,
              `Refunds apply.\n\`\`\`axon-constraints\n{"refund_window_days":${days}}\n\`\`\``,
            ),
            metadata: { docType: 'policy', jurisdiction: 'IN', productLine: 'concurrent' },
          },
        })
        return response.json().id as string
      }),
    )
    const responses = await Promise.all(
      drafts.map((id) => transition(a, id, { action: 'publish' })),
    )
    expect(responses.map((response) => response.statusCode).sort()).toEqual([200, 409])
  })
  it('persists cited extractive knowledge traces and escalates unsupported questions without an LLM', async () => {
    const conversationId = await createConversationRow(a)
    for (const query of ['refund', 'unanswerable question', 'timeout']) {
      const created = await a.app.inject({
        method: 'POST',
        url: '/v1/runs',
        headers: a.headers,
        payload: {
          conversationId,
          mode: 'knowledge',
          knowledge: {
            query,
            asOf: '2026-02-01T00:00:00.000Z',
            jurisdiction: 'IN',
            productLine: 'store',
          },
        },
      })
      expect(created.statusCode, created.body).toBe(202)
      const id = created.json().id
      const events = await a.app.inject({
        method: 'GET',
        url: `/v1/runs/${id}/events`,
        headers: a.headers,
      })
      expect(events.body).toContain('event: done')
      const replay = (
        await a.app.inject({ method: 'GET', url: `/v1/runs/${id}`, headers: a.headers })
      ).json()
      expect(replay.status).toBe(query === 'refund' ? 'SHADOW_COMPLETE' : 'ESCALATED')
      expect(replay.autonomyLevel).toBe(0)
      expect(replay.tokenCount).toBe(0)
      if (query === 'timeout') {
        expect(replay.evidence).toEqual([])
        expect(replay.steps.at(-1)).toMatchObject({
          kind: 'KNOWLEDGE_RETRIEVAL',
          status: 'FAILED',
          output: { reason: 'lookup_timeout' },
        })
        continue
      }
      expect(replay.evidence[0].tool).toBe('search_knowledge')
      const draft = replay.steps.find(
        (step: { kind: string }) => step.kind === 'KNOWLEDGE_SYNTHESIS',
      )
      expect(draft.output.grounded).toBe(query === 'refund')
      if (query === 'refund')
        expect(draft.output.claims[0].chunkId).toBe(replay.evidence[0].result.hits[0].id)
      else expect(replay.steps.at(-1).output.reason).toBe('grounding_failure')
    }
    const missing = await a.app.inject({
      method: 'POST',
      url: '/v1/runs',
      headers: a.headers,
      payload: { conversationId, mode: 'knowledge' },
    })
    expect(missing.statusCode).toBe(400)
  })
})
