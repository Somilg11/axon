import { randomUUID } from 'node:crypto'
import { expect, it } from 'vitest'
import { createHarness, hasDatabase, TEST_PASSWORD } from './harness.js'

it.skipIf(!hasDatabase)('answers different customers of one bot at the same time', async () => {
  // Hold each request inside retrieval until the test has seen the ones it expects.
  let active = 0
  let release = () => {}
  let gate = Promise.resolve()
  const hold = () => (gate = new Promise((resolve) => (release = resolve)))
  const h = await createHarness(undefined, undefined, {
    embeddingModel: 'test',
    embed: async (texts) => texts.map(() => Array<number>(384).fill(1)),
    rerank: async (_, rows) => {
      active++
      await gate
      return rows.map(() => 0.99)
    },
  })
  try {
    const send = (path: string, payload: Record<string, unknown>, headers = h.headers) =>
      h.app.inject({
        method: 'POST',
        url: '/v1/' + path,
        headers: { ...headers, 'idempotency-key': randomUUID() },
        payload,
      })
    const policy = await send('knowledge', {
      title: 'Pickup',
      sourceRef: 'concurrency-v1',
      content: '# Pickup\nPickup is available at the front desk.',
      effectiveFrom: '2020-01-01T00:00:00.000Z',
      metadata: { docType: 'policy', jurisdiction: 'IN', productLine: 'store' },
    })
    const documentId = policy.json().id
    await send(`knowledge/${documentId}/transitions`, { action: 'publish' })
    const bot = await send('bots', { name: 'Busy', instruction: 'Keep it brief', documentId })
    const issued = await send(`bots/${bot.json().id}/key`, {
      action: 'rotate',
      password: TEST_PASSWORD,
    })
    const headers = { authorization: 'Bearer ' + issued.json().key }
    const ask = (customer: string) =>
      send(
        'chat',
        { customer, session: 's', requestId: randomUUID(), question: 'Pickup?' },
        headers,
      )

    hold()
    const running = ['a', 'b', 'c', 'd'].map(ask)
    await expect.poll(() => active, { timeout: 5000 }).toBe(4)
    // Every slot is busy, and one conversation never runs twice at once.
    const fifth = await ask('e')
    expect(fifth.statusCode).toBe(429)
    release()
    for (const response of await Promise.all(running)) {
      expect(response.statusCode).toBe(200)
      expect(response.json().outcome).toBe('answered')
    }

    active = 0
    hold()
    const first = ask('a')
    await expect.poll(() => active, { timeout: 5000 }).toBe(1)
    expect((await ask('a')).statusCode).toBe(429)
    release()
    expect((await first).statusCode).toBe(200)
  } finally {
    release()
    await h.close()
  }
})
