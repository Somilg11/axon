import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  createHarness,
  createScenario,
  hasDatabase,
  idempotencyKey,
  type TestHarness,
} from './harness.js'

/**
 * The Phase 1 exit criterion, end to end and entirely over HTTP:
 *
 *   ticket → read payment → read order → retry webhook → order CONFIRMED
 *          → ticket resolved
 *
 * This is §23.1 with the AI removed. Everything the investigation agent will do
 * in Phase 6 is possible here already, by a human with curl — which is the
 * whole point of building the world before the agent. If a person cannot
 * resolve this ticket through the API, no agent will either.
 */
describe.skipIf(!hasDatabase)('webhook recovery, end to end over HTTP', () => {
  let harness: TestHarness

  beforeAll(async () => {
    harness = await createHarness()
  })

  afterAll(async () => harness?.close())

  it('resolves a stranded order without touching the database directly', async () => {
    const { app, headers } = harness
    const scenario = await createScenario(harness)

    // ── 1. A customer writes in ──────────────────────────────────────────
    const opened = await app.inject({
      method: 'POST',
      url: '/v1/conversations',
      headers: { ...headers, 'idempotency-key': idempotencyKey() },
      payload: {
        customerId: scenario.customerId,
        channel: 'WEB_CHAT',
        subject: 'Payment deducted, order failed',
        priority: 'HIGH',
        body: '₹4,999 was deducted but my order still says payment failed.',
      },
    })
    expect(opened.statusCode).toBe(201)
    const conversationId = opened.json().id

    // ── 2. Read the order. Status alone says "payment failed"… ───────────
    const orderBefore = await app.inject({
      method: 'GET',
      url: `/v1/orders/${scenario.orderId}`,
      headers,
    })
    expect(orderBefore.statusCode).toBe(200)
    expect(orderBefore.json().status).toBe('PAYMENT_FAILED')

    // …but the ledger says the money arrived. That contradiction, visible in a
    // single response, IS the diagnosis.
    expect(orderBefore.json().capturedMinor).toBe(499900)

    // ── 3. Read the payment and its webhook history ──────────────────────
    const payment = await app.inject({
      method: 'GET',
      url: `/v1/payments/${scenario.paymentId}`,
      headers,
    })
    expect(payment.json().status).toBe('CAPTURED')
    expect(payment.json().capturedMinor).toBe(499900)

    const webhooks = await app.inject({
      method: 'GET',
      url: `/v1/payments/${scenario.paymentId}/webhooks`,
      headers,
    })
    expect(webhooks.json()[0]).toMatchObject({
      status: 'FAILED',
      attempts: 3,
      lastError: '504 Gateway Timeout',
    })

    // ── 4. Replay the webhook ────────────────────────────────────────────
    const retry = await app.inject({
      method: 'POST',
      url: `/v1/payments/${scenario.paymentId}/retry-webhook`,
      headers: { ...headers, 'idempotency-key': idempotencyKey() },
    })
    expect(retry.statusCode).toBe(200)

    // The before/after pair is the evidence Phase 8's verification step will
    // compare against `expected_state_after`. `{ ok: true }` would prove nothing.
    expect(retry.json()).toMatchObject({
      delivered: true,
      orderStatusBefore: 'PAYMENT_FAILED',
      orderStatusAfter: 'CONFIRMED',
      orderChanged: true,
    })

    // ── 5. Verify independently, by reading the world again ──────────────
    const orderAfter = await app.inject({
      method: 'GET',
      url: `/v1/orders/${scenario.orderId}`,
      headers,
    })
    expect(orderAfter.json().status).toBe('CONFIRMED')

    // ── 6. Tell the customer, and resolve ────────────────────────────────
    const reply = await app.inject({
      method: 'POST',
      url: `/v1/conversations/${conversationId}/messages`,
      headers,
      payload: {
        direction: 'OUTBOUND',
        authorType: 'HUMAN_AGENT',
        body: 'Your payment did go through — the order is now confirmed.',
      },
    })
    expect(reply.statusCode).toBe(201)

    const resolved = await app.inject({
      method: 'PATCH',
      url: `/v1/conversations/${conversationId}/status`,
      headers,
      payload: { status: 'RESOLVED' },
    })
    expect(resolved.statusCode).toBe(200)
    expect(resolved.json().status).toBe('RESOLVED')
  })

  it('refuses to replay a webhook for a payment that never captured', async () => {
    // Without this, "retry the webhook" becomes "confirm orders nobody paid
    // for" — the single most dangerous thing this endpoint could do.
    const scenario = await createScenario(harness, {
      paymentStatus: 'FAILED',
      captured: false,
    })

    const response = await harness.app.inject({
      method: 'POST',
      url: `/v1/payments/${scenario.paymentId}/retry-webhook`,
      headers: { ...harness.headers, 'idempotency-key': idempotencyKey() },
    })

    expect(response.statusCode).toBe(422)
    expect(response.json()).toMatchObject({
      code: 'invariant_violation',
      rule: 'webhook.retry_requires_capture',
    })
  })

  it('is a no-op on a webhook that already delivered', async () => {
    const scenario = await createScenario(harness)

    const first = await harness.app.inject({
      method: 'POST',
      url: `/v1/payments/${scenario.paymentId}/retry-webhook`,
      headers: { ...harness.headers, 'idempotency-key': idempotencyKey() },
    })
    expect(first.json().orderChanged).toBe(true)

    // A DIFFERENT idempotency key, so the plugin does not shield the service.
    // The service itself must be safe to call twice.
    const second = await harness.app.inject({
      method: 'POST',
      url: `/v1/payments/${scenario.paymentId}/retry-webhook`,
      headers: { ...harness.headers, 'idempotency-key': idempotencyKey() },
    })
    expect(second.statusCode).toBe(200)
    expect(second.json()).toMatchObject({ delivered: true, orderChanged: false })
  })

  it('reopens a resolved conversation when the customer replies', async () => {
    const scenario = await createScenario(harness)
    const { app, headers } = harness

    const opened = await app.inject({
      method: 'POST',
      url: '/v1/conversations',
      headers: { ...headers, 'idempotency-key': idempotencyKey() },
      payload: {
        customerId: scenario.customerId,
        channel: 'EMAIL',
        body: 'Still broken.',
      },
    })
    const conversationId = opened.json().id

    await app.inject({
      method: 'PATCH',
      url: `/v1/conversations/${conversationId}/status`,
      headers,
      payload: { status: 'RESOLVED' },
    })

    await app.inject({
      method: 'POST',
      url: `/v1/conversations/${conversationId}/messages`,
      headers,
      payload: { direction: 'INBOUND', authorType: 'CUSTOMER', body: 'This is still not fixed.' },
    })

    const detail = await app.inject({
      method: 'GET',
      url: `/v1/conversations/${conversationId}`,
      headers,
    })
    // Reopen rate within 72h is a headline quality metric (§11.1); it is only
    // measurable because this is a transition rather than a new ticket.
    expect(detail.json().status).toBe('OPEN')
  })
})
