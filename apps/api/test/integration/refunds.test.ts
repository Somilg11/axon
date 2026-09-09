import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  createHarness,
  createScenario,
  hasDatabase,
  idempotencyKey,
  type TestHarness,
} from './harness.js'

describe.skipIf(!hasDatabase)('refunds over HTTP', () => {
  let harness: TestHarness

  beforeAll(async () => {
    harness = await createHarness()
  })

  afterAll(async () => harness?.close())

  const delivered = (overrides = {}) =>
    createScenario(harness, {
      orderStatus: 'DELIVERED',
      paymentStatus: 'CAPTURED',
      deliveredDaysAgo: 3,
      failedWebhook: false,
      ...overrides,
    })

  it('reports eligibility without performing anything', async () => {
    const scenario = await delivered()
    const response = await harness.app.inject({
      method: 'GET',
      url: `/v1/refunds/eligibility?paymentId=${scenario.paymentId}&amountMinor=100000`,
      headers: harness.headers,
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      eligible: true,
      violations: [],
      maxRefundableMinor: 499900,
      requiresApproval: false,
    })

    const refunds = await harness.prisma.refund.count({ where: { paymentId: scenario.paymentId } })
    expect(refunds).toBe(0)
  })

  it('separates "needs a human" from "not allowed"', async () => {
    // ₹85,000 on a valid order is permissible; it simply is not autonomous.
    // Conflating the two would refuse a legitimate refund outright.
    const scenario = await delivered({ amountMinor: 8_500_000 })
    const response = await harness.app.inject({
      method: 'GET',
      url: `/v1/refunds/eligibility?paymentId=${scenario.paymentId}&amountMinor=8500000`,
      headers: harness.headers,
    })

    expect(response.json()).toMatchObject({ eligible: true, requiresApproval: true })
  })

  it('blocks a refund once the window has closed, naming the rule', async () => {
    const scenario = await delivered({ deliveredDaysAgo: 45, placedDaysAgo: 50 })
    const response = await harness.app.inject({
      method: 'POST',
      url: '/v1/refunds',
      headers: { ...harness.headers, 'idempotency-key': idempotencyKey() },
      payload: { paymentId: scenario.paymentId, amountMinor: 100000 },
    })

    expect(response.statusCode).toBe(422)
    expect(response.json()).toMatchObject({
      code: 'invariant_violation',
      rule: 'refund.window_expired',
    })
  })

  it('will not refund more than remains after an earlier refund', async () => {
    const scenario = await delivered()
    const refund = (amountMinor: number) =>
      harness.app.inject({
        method: 'POST',
        url: '/v1/refunds',
        headers: { ...harness.headers, 'idempotency-key': idempotencyKey() },
        payload: { paymentId: scenario.paymentId, amountMinor },
      })

    expect((await refund(300000)).statusCode).toBe(201)

    // 300000 + 300000 > 499900 captured. The second must fail on arithmetic,
    // not on policy.
    const second = await refund(300000)
    expect(second.statusCode).toBe(422)
    expect(second.json().rule).toBe('refund.exceeds_refundable_amount')

    // What remains is still refundable.
    expect((await refund(199900)).statusCode).toBe(201)
  })

  it('drives the payment projection from the ledger as refunds land', async () => {
    const scenario = await delivered()
    const url = `/v1/payments/${scenario.paymentId}`

    await harness.app.inject({
      method: 'POST',
      url: '/v1/refunds',
      headers: { ...harness.headers, 'idempotency-key': idempotencyKey() },
      payload: { paymentId: scenario.paymentId, amountMinor: 200000 },
    })

    const partial = await harness.app.inject({ method: 'GET', url, headers: harness.headers })
    expect(partial.json()).toMatchObject({
      status: 'PARTIALLY_REFUNDED',
      capturedMinor: 499900,
      refundedMinor: 200000,
    })

    await harness.app.inject({
      method: 'POST',
      url: '/v1/refunds',
      headers: { ...harness.headers, 'idempotency-key': idempotencyKey() },
      payload: { paymentId: scenario.paymentId, amountMinor: 299900 },
    })

    const full = await harness.app.inject({ method: 'GET', url, headers: harness.headers })
    expect(full.json().status).toBe('REFUNDED')

    // And the order follows once everything is back.
    const order = await harness.app.inject({
      method: 'GET',
      url: `/v1/orders/${scenario.orderId}`,
      headers: harness.headers,
    })
    expect(order.json().status).toBe('REFUNDED')
  })

  it('refuses to refund digital goods', async () => {
    const scenario = await delivered({ digitalGoods: true })
    const response = await harness.app.inject({
      method: 'POST',
      url: '/v1/refunds',
      headers: { ...harness.headers, 'idempotency-key': idempotencyKey() },
      payload: { paymentId: scenario.paymentId, amountMinor: 10000 },
    })
    expect(response.json().rule).toBe('refund.digital_goods_prohibited')
  })
})
