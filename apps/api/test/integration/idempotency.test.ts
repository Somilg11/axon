import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  createHarness,
  createScenario,
  hasDatabase,
  idempotencyKey,
  type TestHarness,
} from './harness.js'

/**
 * Phase 1 exit criterion: replaying an `Idempotency-Key` returns the prior
 * result and produces no second side effect.
 *
 * The failure being prevented is concrete: a client times out mid-refund, does
 * not know whether it succeeded, and retries. Without this, the customer is
 * refunded twice.
 */
describe.skipIf(!hasDatabase)('idempotency', () => {
  let harness: TestHarness

  beforeAll(async () => {
    harness = await createHarness()
  })

  afterAll(async () => harness?.close())

  it('replays the original response and creates nothing new', async () => {
    const { app, headers, prisma } = harness
    const scenario = await createScenario(harness, {
      orderStatus: 'DELIVERED',
      paymentStatus: 'CAPTURED',
      deliveredDaysAgo: 3,
      failedWebhook: false,
    })
    const key = idempotencyKey('refund')

    const first = await app.inject({
      method: 'POST',
      url: '/v1/refunds',
      headers: { ...headers, 'idempotency-key': key },
      payload: { paymentId: scenario.paymentId, amountMinor: 100000, reason: 'goodwill' },
    })
    expect(first.statusCode).toBe(201)

    const second = await app.inject({
      method: 'POST',
      url: '/v1/refunds',
      headers: { ...headers, 'idempotency-key': key },
      payload: { paymentId: scenario.paymentId, amountMinor: 100000, reason: 'goodwill' },
    })

    expect(second.statusCode).toBe(201)
    expect(second.headers['idempotency-replayed']).toBe('true')
    // Byte-identical: the caller cannot tell a replay from the original.
    expect(second.json()).toEqual(first.json())

    // The part that actually matters — the money moved once.
    const refunds = await prisma.refund.count({ where: { paymentId: scenario.paymentId } })
    expect(refunds).toBe(1)

    const ledger = await prisma.transaction.count({
      where: { paymentId: scenario.paymentId, type: 'REFUND' },
    })
    expect(ledger).toBe(1)
  })

  it('rejects the same key with a different body', async () => {
    // A reused key, or a retry that mutated its payload. Replaying the first
    // response would silently discard the second request.
    const { app, headers } = harness
    const scenario = await createScenario(harness, {
      orderStatus: 'DELIVERED',
      deliveredDaysAgo: 3,
      failedWebhook: false,
    })
    const key = idempotencyKey('reuse')

    await app.inject({
      method: 'POST',
      url: '/v1/refunds',
      headers: { ...headers, 'idempotency-key': key },
      payload: { paymentId: scenario.paymentId, amountMinor: 50000 },
    })

    const conflicting = await app.inject({
      method: 'POST',
      url: '/v1/refunds',
      headers: { ...headers, 'idempotency-key': key },
      payload: { paymentId: scenario.paymentId, amountMinor: 250000 },
    })

    expect(conflicting.statusCode).toBe(409)
    expect(conflicting.json().code).toBe('idempotency_key_reused')
  })

  it('is insensitive to key order in the body', async () => {
    // A client whose serializer reorders fields between attempts must not be
    // told its key was reused — the request is identical, the bytes are not.
    const { app, headers } = harness
    const scenario = await createScenario(harness, {
      orderStatus: 'DELIVERED',
      deliveredDaysAgo: 3,
      failedWebhook: false,
    })
    const key = idempotencyKey('order')

    const first = await app.inject({
      method: 'POST',
      url: '/v1/refunds',
      headers: { ...headers, 'idempotency-key': key },
      payload: { paymentId: scenario.paymentId, amountMinor: 60000, reason: 'wrong_item' },
    })
    const second = await app.inject({
      method: 'POST',
      url: '/v1/refunds',
      headers: { ...headers, 'idempotency-key': key },
      payload: { reason: 'wrong_item', amountMinor: 60000, paymentId: scenario.paymentId },
    })

    expect(first.statusCode).toBe(201)
    expect(second.statusCode).toBe(201)
    expect(second.headers['idempotency-replayed']).toBe('true')
  })

  it('requires the header on creating endpoints', async () => {
    const response = await harness.app.inject({
      method: 'POST',
      url: '/v1/customers',
      headers: harness.headers,
      payload: { name: 'No Key' },
    })
    expect(response.statusCode).toBe(400)
    expect(response.json().code).toBe('validation_failed')
  })

  it('releases the key when the request fails, so a genuine retry works', async () => {
    // Locking a key on a 4xx converts a transient failure into a permanent one.
    const { app, headers } = harness
    const scenario = await createScenario(harness, {
      orderStatus: 'DELIVERED',
      deliveredDaysAgo: 3,
      failedWebhook: false,
    })
    const key = idempotencyKey('release')

    const rejected = await app.inject({
      method: 'POST',
      url: '/v1/refunds',
      headers: { ...headers, 'idempotency-key': key },
      // Exceeds what was captured.
      payload: { paymentId: scenario.paymentId, amountMinor: 9_999_999 },
    })
    expect(rejected.statusCode).toBe(422)

    const retried = await app.inject({
      method: 'POST',
      url: '/v1/refunds',
      headers: { ...headers, 'idempotency-key': key },
      payload: { paymentId: scenario.paymentId, amountMinor: 9_999_999 },
    })
    // Same key, same body: it must be re-evaluated rather than replayed.
    expect(retried.statusCode).toBe(422)
  })

  it('scopes keys per endpoint', async () => {
    // The same key on a different operation is a different operation.
    const { app, headers } = harness
    const scenario = await createScenario(harness)
    const key = idempotencyKey('shared')

    const customer = await app.inject({
      method: 'POST',
      url: '/v1/customers',
      headers: { ...headers, 'idempotency-key': key },
      payload: { name: 'Shared Key' },
    })
    expect(customer.statusCode).toBe(201)

    const webhook = await app.inject({
      method: 'POST',
      url: `/v1/payments/${scenario.paymentId}/retry-webhook`,
      headers: { ...headers, 'idempotency-key': key },
    })
    expect(webhook.statusCode).toBe(200)
  })
})
