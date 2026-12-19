import { randomUUID } from 'node:crypto'
import { expect, it } from 'vitest'
import { createHarness, hasDatabase } from './harness.js'
it.skipIf(!hasDatabase)(
  'aggregates authorized UTC calendar activity and distinguishes setup from integration',
  async () => {
    const h = await createHarness([
      { key: 'owner', role: 'ORG_OWNER', workspaceId: null },
      { key: 'viewer', role: 'VIEWER' },
    ])
    const foreign = await createHarness()
    try {
      const get = (headers = h.headers, query = 'days=7') =>
        h.app.inject({ method: 'GET', url: '/v1/bots/overview?' + query, headers })
      const empty = (await get()).json()
      expect(empty.usage.all).toMatchObject({ messages: 0, total: 0, usd: 0 })
      expect(empty.daily).toHaveLength(7)
      expect(empty.progress).toMatchObject({ bots: 0, integration: 0, activeKeys: 0 })
      const now = new Date(),
        botId = randomUUID()
      await h.prisma.supportBot.create({
        data: {
          id: botId,
          organizationId: h.organizationId,
          workspaceId: h.workspaceId,
          name: 'Overview test',
          instruction: 'Keep it brief',
          documentId: 'test-policy',
          tokenHash: 'synthetic-not-a-real-key',
          prefix: 'synthetic',
        },
      })
      const from = new Date(empty.from)
      const make = (
        day: Date,
        source: string | null,
        outcome: string,
        failure = false,
        limited = false,
      ) =>
        h.prisma.botTurn.create({
          data: {
            id: randomUUID(),
            organizationId: h.organizationId,
            workspaceId: h.workspaceId,
            botId,
            sessionHash: randomUUID(),
            requestId: randomUUID(),
            fingerprint: 'test',
            question: 'Synthetic',
            latencyMs: 1,
            source,
            limited,
            result: { outcome, failure, quota: false },
            ...(source ? { attempts: [] } : {}),
            createdAt: day,
          },
        })
      await make(now, 'Playground', 'answered')
      await make(now, 'Playground', 'handoff', true)
      await make(now, 'Integration', 'answered')
      await make(new Date(from.getTime() - 1), 'Integration', 'answered')
      await make(now, null, 'handoff')
      await make(now, 'Integration', 'handoff', false, true)
      const response = await get()
      expect(response.statusCode).toBe(200)
      const report = response.json()
      expect(report.timezone).toBe('UTC')
      expect(report.usage.all).toMatchObject({
        messages: 4,
        answered: 2,
        handoffs: 2,
        failures: 1,
        limited: 1,
        total: null,
        usd: null,
      })
      const today = report.daily.find(
        (day: { day: string }) => day.day === now.toISOString().slice(0, 10),
      )
      expect(today).toMatchObject({
        messages: 4,
        answered: 2,
        handoffs: 2,
        errors: 1,
        integration: 1,
        playground: 2,
        legacy: 1,
      })
      expect(report.progress).toMatchObject({
        bots: 1,
        activeKeys: 1,
        testAnswers: 1,
        testHandoffs: 1,
        integration: 2,
      })
      expect((await get(foreign.headers)).json().usage.all.messages).toBe(0)
      expect((await get(h.as('viewer'))).statusCode).toBe(403)
      expect(
        (await get({ ...h.headers, 'x-axon-workspace': foreign.workspaceId })).statusCode,
      ).toBe(403)
      expect((await get(h.headers, 'days=31')).statusCode).toBe(400)
      expect((await get(h.headers, 'days=7&workspaceId=other')).statusCode).toBe(400)
    } finally {
      await h.close()
      await foreign.close()
    }
  },
)
