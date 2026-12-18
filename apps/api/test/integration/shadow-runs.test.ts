import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { newId } from '@axon/core'
import { createPrismaClient, withTenant } from '@axon/db'
import type { ModelPort, EvidenceRecord } from '@axon/agents'
import type { StructuredResult } from '@axon/llm'
import {
  createHarness,
  createConversationRow,
  createScenario,
  hasDatabase,
  type TestHarness,
} from './harness.js'

const model: ModelPort = {
  generateStructured: async (options) => {
    const data = JSON.parse(options.prompt).untrusted_data as {
      resources?: { orderIds: string[]; paymentIds: string[] }
      evidence?: string
    }
    let value: unknown
    if (options.step === 'triage')
      value = {
        category: 'PAYMENT',
        subcategory: 'PAYMENT_DEDUCTED_ORDER_FAILED',
        intent: 'RESOLVE_FAILED_ORDER',
        priority: 'HIGH',
        sentiment: 'NEGATIVE',
        customer_effort: 'FIRST_CONTACT',
        language: 'en',
        pii_detected: [],
        requires_investigation: true,
        suggested_playbook: 'payment_webhook_recovery',
        confidence: 0.93,
        duplicate_of: null,
        spam: false,
        abuse: false,
        human_requested: false,
      }
    else {
      const evidence = JSON.parse(data.evidence ?? '[]') as EvidenceRecord[]
      value =
        evidence.length === 0
          ? { kind: 'read', tool: 'get_payment', id: data.resources?.paymentIds[0] }
          : evidence.length === 1
            ? { kind: 'read', tool: 'get_order', id: data.resources?.orderIds[0] }
            : evidence.length === 2
              ? { kind: 'read', tool: 'check_webhook_status', id: data.resources?.paymentIds[0] }
              : {
                  kind: 'conclude',
                  output: {
                    root_cause: 'PAYMENT_WEBHOOK_FAILURE',
                    evidence_ids: evidence.map((e) => e.id),
                    reasoning: 'Captured ledger, failed order, failed webhook.',
                    confidence: 0.94,
                    recommended_action: 'RETRY_WEBHOOK',
                    alternatives_considered: ['REFUND'],
                    unknowns: [],
                  },
                }
    }
    return {
      value: options.schema.parse(value) as never,
      metadata: {
        provider: 'openai',
        model: 'fixture-model',
        label: 'fixture/1',
        step: options.step,
        usage: { inputTokens: 100, outputTokens: 30, totalTokens: 130 },
        costCredits: 0.01,
        latencyMs: 5,
        attempt: 0,
        failedOver: [],
        promptVersion: options.promptVersion,
      },
    } as StructuredResult<never>
  },
}

describe.skipIf(!hasDatabase)('shadow runs over the public API', () => {
  let h: TestHarness
  let other: TestHarness
  let conversationId: string
  let paymentId: string
  let orderId: string
  let demoId: string
  beforeAll(async () => {
    h = await createHarness(
      [
        { key: 'owner', role: 'ORG_OWNER', workspaceId: null, piiAccess: true },
        { key: 'analyst', role: 'ANALYST' },
        { key: 'agent', role: 'SUPPORT_AGENT' },
        { key: 'finance', role: 'BILLING_MANAGER', workspaceId: null },
      ],
      model,
    )
    other = await createHarness()
    const scenario = await createScenario(h)
    paymentId = scenario.paymentId
    orderId = scenario.orderId
    conversationId = await createConversationRow(h, { customerId: scenario.customerId })
    await h.prisma.message.create({
      data: {
        id: newId('msg'),
        organizationId: h.organizationId,
        workspaceId: h.workspaceId,
        conversationId,
        direction: 'INBOUND',
        authorType: 'CUSTOMER',
        body: 'Contact person@example.com. My payment went through but order failed.',
        redactedBody: 'Contact [EMAIL]. My payment went through but order failed.',
      },
    })
    await h.prisma.membership.updateMany({
      where: { userId: h.userIds.agent },
      data: { queueId: h.queueId },
    })
  })
  afterAll(async () => {
    await h?.close()
    await other?.close()
  })
  const get = (path: string, headers = h.headers) =>
    h.app.inject({ method: 'GET', url: `/v1${path}`, headers })
  async function start(mode: string) {
    const response = await h.app.inject({
      method: 'POST',
      url: '/v1/runs',
      headers: h.headers,
      payload: { conversationId, mode },
    })
    expect(response.statusCode).toBe(202)
    const id = response.json().id as string
    const events = await get(`/runs/${id}/events`)
    expect(events.statusCode).toBe(200)
    expect(events.body).toContain('event: done')
    return id
  }

  it('stores and replays a clearly labelled demo without modifying the business state', async () => {
    demoId = await start('demo')
    const response = await get(`/runs/${demoId}`)
    expect(response.json()).toMatchObject({
      status: 'SHADOW_COMPLETE',
      mode: 'demo',
      autonomyLevel: 0,
      tokenCount: 0,
    })
    expect(response.json().steps.map((s: { sequence: number }) => s.sequence)).toEqual([1, 2, 3, 4])
    expect(
      response.json().steps.every((s: { output: { fixture: boolean } }) => s.output.fixture),
    ).toBe(true)
    expect((await h.prisma.order.findUniqueOrThrow({ where: { id: orderId } })).status).toBe(
      'PAYMENT_FAILED',
    )
  })
  it('backfills only missed SSE steps after reconnect', async () => {
    const response = await h.app.inject({
      method: 'GET',
      url: `/v1/runs/${demoId}/events`,
      headers: { ...h.headers, 'last-event-id': '2' },
    })
    expect(response.body).toContain('id: 3\n')
    expect(response.body).toContain('id: 4\n')
    expect(response.body).not.toContain('id: 1\n')
    expect(response.body).not.toContain('id: 2\n')
  })
  it('triage persists exact model attribution and usage in L0', async () => {
    const id = await start('triage')
    const result = (await get(`/runs/${id}`)).json()
    expect(result).toMatchObject({
      status: 'SHADOW_COMPLETE',
      autonomyLevel: 0,
      tokenCount: 130,
      costCredits: 0.01,
    })
    expect(result.steps[0]).toMatchObject({
      kind: 'TRIAGE',
      promptVersion: 'triage/1.0.0',
      provider: 'openai',
      model: 'fixture-model',
      modelVersion: 'fixture/1',
      inputTokens: 100,
      outputTokens: 30,
    })
    expect(JSON.stringify(result)).not.toContain('person@example.com')
  })
  it('investigates the actual webhook fixture through the gateway and preserves evidence', async () => {
    const snapshot = async () =>
      Promise.all([
        h.prisma.order.findUniqueOrThrow({ where: { id: orderId } }),
        h.prisma.payment.findUniqueOrThrow({ where: { id: paymentId } }),
        h.prisma.webhookDelivery.findMany({ where: { paymentId } }),
        h.prisma.transaction.findMany({ where: { paymentId } }),
        h.prisma.message.findMany({ where: { conversationId } }),
        h.prisma.conversation.findUniqueOrThrow({ where: { id: conversationId } }),
      ])
    const before = await snapshot()
    const id = await start('investigation')
    expect(await snapshot()).toEqual(before)
    const result = (await get(`/runs/${id}`)).json()
    expect(result).toMatchObject({
      status: 'SHADOW_COMPLETE',
      rootCause: 'PAYMENT_WEBHOOK_FAILURE',
      tokenCount: 650,
    })
    expect(result.evidence.map((e: { tool: string }) => e.tool)).toEqual([
      'get_payment',
      'get_order',
      'check_webhook_status',
    ])
    const calls = await h.prisma.toolCall.findMany({ where: { runId: id } })
    expect(calls).toHaveLength(3)
    expect(
      calls.every(
        (call) => call.agentRole === 'investigation_agent' && call.status === 'SUCCEEDED',
      ),
    ).toBe(true)
    expect((await h.prisma.order.findUniqueOrThrow({ where: { id: orderId } })).status).toBe(
      'PAYMENT_FAILED',
    )
    expect(await h.prisma.refund.count({ where: { paymentId } })).toBe(0)
  })
  it('refuses analyst execution and finance access', async () => {
    const result = await h.app.inject({
      method: 'POST',
      url: '/v1/runs',
      headers: h.as('analyst'),
      payload: { conversationId, mode: 'demo' },
    })
    expect(result.statusCode).toBe(403)
    expect((await get('/tickets', h.as('finance'))).statusCode).toBe(403)
    expect((await get(`/runs/${demoId}`, h.as('finance'))).statusCode).toBe(403)
  })
  it('lists unassigned tickets for organization owners within the selected workspace', async () => {
    const tickets = (await get('/tickets')).json().data as Array<{ id: string }>
    expect(tickets.some((row) => row.id === conversationId)).toBe(true)
    const foreign = await get('/tickets', { ...h.headers, 'x-axon-workspace': other.workspaceId })
    expect([403, 404]).toContain(foreign.statusCode)
  })
  it('enforces queue boundaries on list, detail, start, and replay', async () => {
    const queueId = newId('ws')
    await h.prisma.queue.create({
      data: {
        id: queueId,
        organizationId: h.organizationId,
        workspaceId: h.workspaceId,
        name: 'other',
      },
    })
    const hidden = await createConversationRow(h, { queueId })
    const visible = (await get('/tickets', h.as('agent'))).json().data as Array<{ id: string }>
    expect(visible.some((ticket) => ticket.id === hidden)).toBe(false)
    const startResponse = await h.app.inject({
      method: 'POST',
      url: '/v1/runs',
      headers: h.as('agent'),
      payload: { conversationId: hidden, mode: 'demo' },
    })
    expect(startResponse.statusCode).toBe(403)
    expect((await get(`/conversations/${hidden}`, h.as('agent'))).statusCode).toBe(403)
  })
  it('refuses cross-tenant run replay and direct unfiltered reads under RLS', async () => {
    expect((await get(`/runs/${demoId}`, other.headers)).statusCode).toBe(404)
    expect((await get(`/runs/${demoId}/events`, other.headers)).statusCode).toBe(404)
    const appDb = createPrismaClient({ databaseUrl: process.env.DATABASE_URL! })
    try {
      const visible = await withTenant(
        appDb,
        { organizationId: other.organizationId },
        async (db) => ({
          runs: await db.run.findMany({ where: { id: demoId } }),
          steps: await db.runStep.findMany({ where: { runId: demoId } }),
          evidence: await db.evidence.findMany({ where: { runId: demoId } }),
        }),
      )
      expect(visible).toEqual({ runs: [], steps: [], evidence: [] })
    } finally {
      await appDb.$disconnect()
    }
  })
  it('requires a PII grant and reason, then writes a field-level audit record', async () => {
    const message = await h.prisma.message.findFirstOrThrow({ where: { conversationId } })
    const request = {
      method: 'POST' as const,
      url: `/v1/conversations/${conversationId}/unmask`,
      payload: { messageId: message.id, reason: 'Customer requested a contact correction.' },
    }
    expect((await h.app.inject({ ...request, headers: h.as('analyst') })).statusCode).toBe(403)
    const response = await h.app.inject({ ...request, headers: h.headers })
    expect(response.statusCode).toBe(200)
    expect(response.json().body).toContain('person@example.com')
    const audit = await h.prisma.auditLog.findFirstOrThrow({
      where: { organizationId: h.organizationId, action: 'pii.unmasked', targetId: message.id },
    })
    expect(audit.after).toMatchObject({ field: 'body', reason: request.payload.reason })
    expect(JSON.stringify(audit)).not.toContain('person@example.com')
  })
})
