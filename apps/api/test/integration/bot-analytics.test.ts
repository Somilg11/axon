import { randomUUID } from 'node:crypto'
import { expect, it } from 'vitest'
import { createHarness, hasDatabase } from './harness.js'

it.skipIf(!hasDatabase)(
  'scopes UTC daily analytics and usage to one authorized bot, including a single event and unknown history',
  async () => {
    const h = await createHarness([
        { key: 'owner', role: 'ORG_OWNER', workspaceId: null },
        { key: 'viewer', role: 'VIEWER' },
      ]),
      foreign = await createHarness()
    try {
      const ids = [randomUUID(), randomUUID()]
      for (const id of ids)
        await h.prisma.supportBot.create({
          data: {
            id,
            organizationId: h.organizationId,
            workspaceId: h.workspaceId,
            name: 'Synthetic analytics ' + id,
            instruction: 'Brief',
            documentId: 'fixture',
          },
        })
      const get = (id = ids[0]!, query = 'days=1', headers = h.headers) =>
        h.app.inject({ method: 'GET', url: '/v1/bots/' + id + '/analytics?' + query, headers })
      const empty = (await get()).json()
      expect(empty.daily).toHaveLength(1)
      expect(empty.daily[0]).toMatchObject({ messages: 0, errors: 0 })
      expect(empty.usage.all.total).toBe(0)
      expect(empty.median).toBeNull()
      const from = new Date(empty.from),
        through = new Date(empty.through)
      async function turn(
        botId: string,
        date: Date,
        outcome: string,
        legacy = false,
        limited = false,
        failure = false,
      ) {
        await h.prisma.botTurn.create({
          data: {
            id: randomUUID(),
            organizationId: h.organizationId,
            workspaceId: h.workspaceId,
            botId,
            sessionHash: randomUUID(),
            requestId: randomUUID(),
            fingerprint: 'fixture',
            question: 'Private synthetic question should stay out of charts',
            latencyMs: 42,
            source: legacy ? null : 'Playground',
            ...(legacy ? {} : { attempts: [] }),
            limited,
            result: {
              outcome,
              failure,
              quota: false,
              answer: 'Synthetic saved response',
              reason: 'Synthetic test',
              lookup: 'Not required',
              provider: 'Local',
              citations: [],
            },
            createdAt: date,
          },
        })
      }
      await turn(ids[0]!, from, 'answered', false, false, true)
      await turn(ids[1]!, from, 'handoff')
      await turn(ids[0]!, new Date(from.getTime() - 1), 'handoff', true)
      await turn(ids[0]!, through, 'answered')
      await turn(ids[0]!, from, 'handoff', false, true)
      const one = await get(),
        data = one.json()
      expect(one.statusCode).toBe(200)
      expect(one.headers['cache-control']).toBe('no-store')
      expect(data.botId).toBe(ids[0])
      expect(data.timezone).toBe('UTC')
      expect(data.daily).toEqual([
        { day: empty.from.slice(0, 10), messages: 1, answered: 1, handoffs: 0, errors: 1 },
      ])
      expect(data.usage.all).toMatchObject({
        messages: 1,
        answered: 1,
        handoffs: 0,
        failures: 1,
        limited: 1,
        total: 0,
        usd: 0,
        attempts: 0,
      })
      expect(data.median).toBe(42)
      expect(data.usage.groups.every((row: { botId: string }) => row.botId === ids[0])).toBe(true)
      expect(one.body).not.toContain('Private synthetic question')
      expect((await get(ids[1])).json().usage.all).toMatchObject({
        messages: 1,
        answered: 0,
        handoffs: 1,
        failures: 0,
      })
      const seven = (await get(ids[0], 'days=7')).json()
      expect(seven.daily).toHaveLength(7)
      expect(seven.usage.all).toMatchObject({ messages: 2, total: null, usd: null })
      const history = (
        await h.app.inject({
          method: 'GET',
          url: '/v1/bots/' + ids[0] + '/report?days=1&window=utc',
          headers: h.headers,
        })
      ).json()
      expect(history.messages).toBe(1)
      expect(history.recent).toHaveLength(1)
      expect((await get(ids[0], 'days=31')).statusCode).toBe(400)
      expect((await get(ids[0], 'days=1&botId=' + ids[1])).statusCode).toBe(400)
      expect((await get(ids[0], 'days=1', h.as('viewer'))).statusCode).toBe(403)
      expect((await get(ids[0], 'days=1', foreign.headers)).statusCode).toBe(404)
      expect(
        (await get(ids[0], 'days=1', { ...h.headers, 'x-axon-workspace': foreign.workspaceId }))
          .statusCode,
      ).toBe(403)
    } finally {
      await h.close()
      await foreign.close()
    }
  },
)
