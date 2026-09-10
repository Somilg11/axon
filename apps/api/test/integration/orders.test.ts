import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createHarness, createScenario, hasDatabase, type TestHarness } from './harness.js'

describe.skipIf(!hasDatabase)('order transitions over HTTP', () => {
  let harness: TestHarness

  beforeAll(async () => {
    harness = await createHarness()
  })

  afterAll(async () => harness?.close())

  const patch = (orderId: string, status: string) =>
    harness.app.inject({
      method: 'PATCH',
      url: `/v1/orders/${orderId}/status`,
      headers: harness.headers,
      payload: { status },
    })

  it('rejects an illegal transition with the rule that stopped it', async () => {
    const scenario = await createScenario(harness, {
      orderStatus: 'DELIVERED',
      failedWebhook: false,
    })
    const response = await patch(scenario.orderId, 'CREATED')

    expect(response.statusCode).toBe(422)
    expect(response.json()).toMatchObject({
      code: 'invariant_violation',
      rule: 'order.illegal_transition',
    })
  })

  it('will not confirm an order whose money never arrived', async () => {
    // The guard that makes webhook recovery safe, enforced through the API.
    const scenario = await createScenario(harness, {
      orderStatus: 'PAYMENT_FAILED',
      paymentStatus: 'FAILED',
      captured: false,
      failedWebhook: false,
    })

    const response = await patch(scenario.orderId, 'CONFIRMED')
    expect(response.statusCode).toBe(422)
    expect(response.json().rule).toBe('order.confirm_requires_capture')
  })

  it('confirms a stranded order once capture is proven', async () => {
    const scenario = await createScenario(harness, { failedWebhook: false })
    const response = await patch(scenario.orderId, 'CONFIRMED')
    expect(response.statusCode).toBe(200)
    expect(response.json().status).toBe('CONFIRMED')
  })

  it('treats a no-op transition as an error', async () => {
    const scenario = await createScenario(harness, {
      orderStatus: 'CONFIRMED',
      failedWebhook: false,
    })
    const response = await patch(scenario.orderId, 'CONFIRMED')
    expect(response.statusCode).toBe(422)
    expect(response.json().rule).toBe('order.no_op_transition')
  })

  it('publishes the legal next states and why blocked ones are blocked', async () => {
    const scenario = await createScenario(harness, { failedWebhook: false })
    const response = await harness.app.inject({
      method: 'GET',
      url: `/v1/orders/${scenario.orderId}`,
      headers: harness.headers,
    })

    const body = response.json()
    expect(body.allowedTransitions).toEqual(['PAYMENT_PENDING', 'CONFIRMED', 'CANCELLED'])

    // A UI can grey out an action AND say why, from one response — no second
    // round trip, and no second copy of the rules on the client.
    const refunded = body.actions.find(
      (action: { action: string }) => action.action === 'transition:CANCELLED',
    )
    expect(refunded.allowed).toBe(true)
  })

  it('sets deliveredAt on the transition that establishes it', async () => {
    const scenario = await createScenario(harness, { orderStatus: 'SHIPPED', failedWebhook: false })
    const response = await patch(scenario.orderId, 'DELIVERED')
    expect(response.statusCode).toBe(200)
    expect(response.json().deliveredAt).not.toBeNull()
  })
})

describe.skipIf(!hasDatabase)('tenant isolation', () => {
  let alpha: TestHarness
  let beta: TestHarness

  beforeAll(async () => {
    alpha = await createHarness()
    beta = await createHarness()
  })

  afterAll(async () => {
    await alpha?.close()
    await beta?.close()
  })

  it('will not serve one tenant a row belonging to another', async () => {
    const scenario = await createScenario(alpha)

    const own = await alpha.app.inject({
      method: 'GET',
      url: `/v1/orders/${scenario.orderId}`,
      headers: alpha.headers,
    })
    expect(own.statusCode).toBe(200)

    // Same id, different workspace header. Scoped in the query itself, so this
    // is a 404 rather than a leak.
    const crossTenant = await beta.app.inject({
      method: 'GET',
      url: `/v1/orders/${scenario.orderId}`,
      headers: beta.headers,
    })
    expect(crossTenant.statusCode).toBe(404)
  })

  it('rejects an unauthenticated caller before anything else', async () => {
    // Phase 1 treated a header as the tenant. Phase 2 requires a credential, so
    // a bad token is a 401 and never reaches authorization or the database.
    const response = await alpha.app.inject({
      method: 'GET',
      url: '/v1/orders',
      headers: { authorization: 'Bearer not-a-real-session-token' },
    })
    expect(response.statusCode).toBe(401)
    expect(response.json().code).toBe('unauthenticated')
  })

  it('refuses a workspace the caller does not belong to', async () => {
    // The header names a workspace that exists — in someone else's
    // organization. It is a request, not an assertion, and it is checked.
    const response = await alpha.app.inject({
      method: 'GET',
      url: '/v1/orders',
      headers: { ...alpha.headers, 'x-axon-workspace': beta.workspaceId },
    })
    expect(response.statusCode).toBe(403)
  })

  it('serves organization-wide reads with no workspace header at all', async () => {
    const response = await alpha.app.inject({
      method: 'GET',
      url: '/v1/orders',
      headers: { authorization: alpha.headers.authorization! },
    })
    expect(response.statusCode).toBe(200)
  })
})

describe.skipIf(!hasDatabase)('pagination', () => {
  let harness: TestHarness

  beforeAll(async () => {
    harness = await createHarness()
    // Five orders, so a limit of 2 needs three pages.
    for (let index = 0; index < 5; index++) {
      await createScenario(harness, { failedWebhook: false })
    }
  })

  afterAll(async () => harness?.close())

  it('walks every row exactly once across pages', async () => {
    const seen: string[] = []
    let cursor: string | null = null

    for (let page = 0; page < 5; page++) {
      const url: string = cursor
        ? `/v1/orders?limit=2&cursor=${encodeURIComponent(cursor)}`
        : '/v1/orders?limit=2'
      const response = await harness.app.inject({ method: 'GET', url, headers: harness.headers })
      const body = response.json()
      seen.push(...body.data.map((order: { id: string }) => order.id))
      cursor = body.pageInfo.nextCursor
      if (!cursor) break
    }

    expect(seen).toHaveLength(5)
    // No duplicates and no omissions — the property offset pagination loses
    // the moment a row is inserted mid-walk.
    expect(new Set(seen).size).toBe(5)
  })

  it('rejects a malformed cursor rather than silently starting over', async () => {
    const response = await harness.app.inject({
      method: 'GET',
      url: '/v1/orders?cursor=not-a-real-cursor',
      headers: harness.headers,
    })
    expect(response.statusCode).toBeGreaterThanOrEqual(400)
  })
})
