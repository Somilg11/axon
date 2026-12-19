import { randomUUID } from 'node:crypto'
import { expect, it } from 'vitest'
import { createHarness, hasDatabase } from './harness.js'

it.skipIf(!hasDatabase)(
  'returns only the signed-in identity and scoped bounded UTC activity, never customer records',
  async () => {
    const h = await createHarness([
      { key: 'owner', role: 'ORG_OWNER', workspaceId: null },
      { key: 'viewer', role: 'VIEWER' },
    ])
    const other = await createHarness()
    try {
      const profile = await h.app.inject({
        method: 'GET',
        url: '/v1/auth/profile',
        headers: h.headers,
      })
      expect(profile.statusCode).toBe(200)
      expect(Object.keys(profile.json()).sort()).toEqual(['email', 'id', 'name'])
      expect(profile.json()).toMatchObject({ id: h.userIds.owner, name: 'owner' })
      expect(profile.headers['cache-control']).toBe('no-store')
      const foreignProfile = (
        await other.app.inject({ method: 'GET', url: '/v1/auth/profile', headers: other.headers })
      ).json()
      expect(foreignProfile.id).not.toBe(profile.json().id)
      expect((await h.app.inject({ method: 'GET', url: '/v1/auth/profile' })).statusCode).toBe(401)
      const get = (headers = h.headers, query = 'days=365') =>
        h.app.inject({ method: 'GET', url: '/v1/bots/activity?' + query, headers })
      const empty = (await get()).json()
      expect(empty.daily).toHaveLength(365)
      expect(empty.daily.every((day: { messages: number }) => day.messages === 0)).toBe(true)
      const from = new Date(empty.from),
        through = new Date(empty.through),
        botId = randomUUID()
      expect(from.getUTCHours()).toBe(0)
      expect(through.getTime() - from.getTime()).toBe(365 * 86400000)
      await h.prisma.supportBot.create({
        data: {
          id: botId,
          organizationId: h.organizationId,
          workspaceId: h.workspaceId,
          name: 'Calendar fixture',
          instruction: 'brief',
          documentId: 'fixture',
        },
      })
      async function turn(createdAt: Date, outcome: string, limited = false) {
        await h.prisma.botTurn.create({
          data: {
            id: randomUUID(),
            organizationId: h.organizationId,
            workspaceId: h.workspaceId,
            botId,
            sessionHash: randomUUID(),
            requestId: randomUUID(),
            fingerprint: 'fixture',
            question: 'Synthetic private text must not reach the aggregate',
            latencyMs: 1,
            source: 'Playground',
            result: { outcome },
            attempts: [],
            createdAt,
            limited,
          },
        })
      }
      await turn(new Date(from.getTime() - 1), 'answered')
      await turn(from, 'answered')
      await turn(new Date(through.getTime() - 1), 'handoff')
      await turn(through, 'answered')
      await turn(new Date(through.getTime() - 1), 'answered', true)
      const response = await get(),
        data = response.json()
      expect(response.statusCode).toBe(200)
      expect(response.headers['cache-control']).toBe('no-store')
      expect(data.timezone).toBe('UTC')
      expect(data.daily[0]).toEqual({
        day: empty.from.slice(0, 10),
        messages: 1,
        answered: 1,
        handoffs: 0,
      })
      expect(data.daily.at(-1)).toMatchObject({ messages: 1, answered: 0, handoffs: 1 })
      expect(data.daily.reduce((n: number, day: { messages: number }) => n + day.messages, 0)).toBe(
        2,
      )
      expect(response.body).not.toContain('Synthetic private text')
      expect(Object.keys(data.daily[0]).sort()).toEqual(['answered', 'day', 'handoffs', 'messages'])
      expect(
        (await get(other.headers)).json().daily.every((day: { messages: number }) => !day.messages),
      ).toBe(true)
      expect((await get(h.as('viewer'))).statusCode).toBe(403)
      expect((await get({ ...h.headers, 'x-axon-workspace': other.workspaceId })).statusCode).toBe(
        403,
      )
      expect((await get(h.headers, 'days=366')).statusCode).toBe(400)
      expect((await get(h.headers, 'days=365&workspaceId=other')).statusCode).toBe(400)
    } finally {
      await h.close()
      await other.close()
    }
  },
)
