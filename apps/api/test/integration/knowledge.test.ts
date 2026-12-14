import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { newWorkspaceId } from '@axon/core'
import { withTenant } from '@axon/db'
import type { KnowledgeModels } from '@axon/knowledge'
import { createHarness, hasDatabase, idempotencyKey, type TestHarness } from './harness.js'

// Controlled inference proves isolation, dates, persistence, and rank fusion. It does not measure live model quality.
const models: KnowledgeModels = {
  embeddingModel: 'test-384',
  embed: async (texts) =>
    texts.map((text) => {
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

describe.skipIf(!hasDatabase)('knowledge HTTP and database boundaries', () => {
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

  it('publishes once, persists typed constraints, and audits the write', async () => {
    const data = source(
      'refund-v1',
      '# Refunds\nRefund requests within 30 days.\n```axon-constraints\n{"refund_window_days":30,"max_auto_refund_inr":5000}\n```',
      '2026-01-01T00:00:00.000Z',
      '2026-03-01T00:00:00.000Z',
    )
    const created = await publish(a, data)
    expect(created.statusCode, created.body).toBe(201)
    expect(created.json().chunkCount).toBeGreaterThan(0)
    const replay = await publish(a, data)
    expect(replay.json().id).toBe(created.json().id)
    expect(
      await a.prisma.auditLog.count({
        where: { organizationId: a.organizationId, action: 'knowledge.document_indexed' },
      }),
    ).toBe(1)
    expect(
      await a.prisma.knowledgeConstraint.count({
        where: { organizationId: a.organizationId, documentId: created.json().id },
      }),
    ).toBe(2)
    const result = await search(a, 'refund')
    expect(result.statusCode, result.body).toBe(200)
    expect(result.json().hits[0].constraints.refund_window_days).toBe(30)
    expect((await publish(a, { ...data, content: 'Changed authority' })).statusCode).toBe(409)
  })
  it('retrieves the old policy before a change and the new policy at the exclusive boundary', async () => {
    expect(
      (
        await publish(
          a,
          source(
            'refund-v2',
            'Refund requests within 14 days.\n```axon-constraints\n{"refund_window_days":14}\n```',
            '2026-03-01T00:00:00.000Z',
          ),
        )
      ).statusCode,
    ).toBe(201)
    const old = (await search(a, 'money back')).json()
    expect(old.hits.every((hit: { title: string }) => hit.title === 'refund-v1')).toBe(true)
    const current = (await search(a, 'refund', { asOf: '2026-03-01T00:00:00.000Z' })).json()
    expect(current.hits[0].title).toBe('refund-v2')
    expect(current.hits[0].constraints.refund_window_days).toBe(14)
  })
  it('retrieves exact error codes and semantic candidates through the real database', async () => {
    expect(
      (
        await publish(
          a,
          source('webhook', '# Webhook recovery\nFor ERR_504, retry the captured payment webhook.'),
        )
      ).statusCode,
    ).toBe(201)
    const result = (await search(a, 'ERR_504')).json()
    expect(result.grounded).toBe(true)
    expect(result.hits.some((hit: { title: string }) => hit.title === 'webhook')).toBe(true)
    expect((await search(a, 'money back')).json().hits[0].title).toBe('refund-v1')
  })
  it('returns no authority on unanswerable queries, foreign metadata, and future policies', async () => {
    for (const [query, overrides] of [
      ['unanswerable question', {}],
      ['refund', { jurisdiction: 'EU' }],
      ['refund', { productLine: 'other' }],
      ['refund', { asOf: '2025-01-01T00:00:00.000Z' }],
    ] as const) {
      expect((await search(a, query, overrides)).json()).toEqual({
        grounded: false,
        reason: 'insufficient_evidence',
        hits: [],
      })
    }
  })
  it('isolates tenant/workspace reads and denies direct partition access', async () => {
    expect((await search(b, 'refund')).json().hits).toEqual([])
    const foreign = await b.app.inject({
      method: 'GET',
      url: '/v1/knowledge',
      headers: { ...b.headers, 'x-axon-workspace': a.workspaceId },
    })
    expect(foreign.statusCode).toBe(403)
    const ws = newWorkspaceId()
    await a.prisma.workspace.create({
      data: { id: ws, organizationId: a.organizationId, name: 'Other', environment: 'SANDBOX' },
    })
    expect(
      (await search(a, 'refund', {}, { ...a.headers, 'x-axon-workspace': ws })).json().hits,
    ).toEqual([])
    await withTenant(b.app.axon.prisma, { organizationId: b.organizationId }, async (db) => {
      expect(await db.$queryRaw`SELECT id FROM kb_chunks`).toEqual([])
      expect(await db.knowledgeConstraint.findMany()).toEqual([])
    })
    const grants = await withTenant(
      a.app.axon.prisma,
      { organizationId: a.organizationId },
      (db) => db.$queryRaw<Array<{ allowed: boolean }>>`SELECT has_table_privilege(
        current_user, 'public.kb_ws_' || md5(${a.workspaceId}), 'SELECT') AS allowed`,
    )
    expect(grants[0]?.allowed).toBe(false)
    await expect(
      withTenant(
        b.app.axon.prisma,
        { organizationId: b.organizationId },
        (db) =>
          db.$executeRaw`SELECT axon_ensure_knowledge_namespace(${a.organizationId}, ${a.workspaceId})`,
      ),
    ).rejects.toThrow()
  })
  it('rechecks archived evidence after reranking and refuses legacy conflicting constraints', async () => {
    const created = await publish(a, {
      ...source('recheck', 'Refunds apply.\n```axon-constraints\n{"refund_window_days":30}\n```'),
      metadata: { docType: 'policy', jurisdiction: 'IN', productLine: 'recheck' },
    })
    const id = created.json().id as string
    const scope = { organizationId: a.organizationId, workspaceId: a.workspaceId }
    const input = {
      query: 'refund',
      asOf: '2026-02-01T00:00:00.000Z',
      jurisdiction: 'IN',
      productLine: 'recheck',
      limit: 5,
    }
    const service = a.app.axon.services.knowledge
    const embedded = await service.embedQuery(input)
    const candidates = await withTenant(a.app.axon.prisma, scope, () =>
      service.candidates(scope, input, embedded),
    )
    const ranked = await service.rank(embedded.query, candidates)
    expect(ranked).toHaveLength(1)
    expect((await transition(a, id, { action: 'archive' })).statusCode).toBe(200)
    const result = await withTenant(a.app.axon.prisma, scope, () =>
      service.result(scope, input, ranked),
    )
    expect(result.hits).toEqual([])
    await expect(
      withTenant(a.app.axon.prisma, scope, () => service.constraints(scope, id, input.asOf)),
    ).rejects.toThrow()
    // Owner-only fixture mutation represents conflicting authority created before lifecycle checks existed.
    await a.prisma.knowledgeDocument.update({ where: { id }, data: { status: 'PUBLISHED' } })
    const conflicting = await a.app.inject({
      method: 'POST',
      url: '/v1/knowledge',
      headers: { ...a.headers, 'idempotency-key': idempotencyKey() },
      payload: {
        ...source(
          'recheck-conflict',
          'Refunds apply.\n```axon-constraints\n{"refund_window_days":7}\n```',
        ),
        metadata: { docType: 'policy', jurisdiction: 'IN', productLine: 'recheck' },
      },
    })
    await a.prisma.knowledgeDocument.update({
      where: { id: conflicting.json().id },
      data: { status: 'PUBLISHED' },
    })
    await expect(
      withTenant(a.app.axon.prisma, scope, () => service.constraints(scope, id, input.asOf)),
    ).rejects.toThrow('conflicting constraints')
    expect((await search(a, 'refund', { productLine: 'recheck' })).statusCode).toBe(409)
  })
  it('rejects writes from readers, missing workspace, and missing idempotency keys', async () => {
    expect((await publish(a, source('forbidden', 'Policy'), a.as('viewer'))).statusCode).toBe(403)
    const response = await a.app.inject({
      method: 'POST',
      url: '/v1/knowledge',
      headers: a.headers,
      payload: source('no-key', 'Policy'),
    })
    expect(response.statusCode).toBe(400)
    expect(
      (
        await a.app.inject({
          method: 'GET',
          url: '/v1/knowledge',
          headers: { authorization: a.headers.authorization! },
        })
      ).statusCode,
    ).toBe(400)
  })
})
