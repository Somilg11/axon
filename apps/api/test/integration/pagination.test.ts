import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { newId } from '@axon/core'
import { createHarness, hasDatabase, type TestHarness } from './harness.js'

describe.skipIf(!hasDatabase)('cursor-paginated operator lists', () => {
  let mine: TestHarness
  let other: TestHarness
  const expected: Record<string, string[]> = {}
  beforeAll(async () => {
    mine = await createHarness()
    other = await createHarness()
    for (const h of [mine, other]) {
      const { organizationId, workspaceId, queueId } = h
      const ids = Array.from({ length: h === mine ? 19 : 1 }, () => newId('cnv'))
      await h.prisma.conversation.createMany({
        data: ids.map((id) => ({
          id,
          organizationId,
          workspaceId,
          queueId,
          subject: 'Cursor fixture',
          channel: 'WEB_CHAT' as const,
        })),
      })
      const runs = ids.map((conversationId) => ({
        id: newId('run'),
        organizationId,
        workspaceId,
        conversationId,
        status: 'SHADOW_COMPLETE',
        mode: 'investigation',
      }))
      await h.prisma.run.createMany({ data: runs })
      if (h === mine) {
        expected.tickets = ids.sort().reverse()
        expected.runs = runs
          .map((run) => run.id)
          .sort()
          .reverse()
      }
    }
  })
  afterAll(async () => {
    await mine?.close()
    await other?.close()
  })
  it.each([
    ['tickets', 'search=Cursor'],
    ['runs', 'status=SHADOW_COMPLETE'],
  ])('paginates %s within the workspace and selected filter', async (endpoint, filter) => {
    const read = async (cursor?: string) => {
      const response = await mine.app.inject({
        method: 'GET',
        url: `/v1/${endpoint}?limit=15&${filter}${cursor ? '&cursor=' + encodeURIComponent(cursor) : ''}`,
        headers: mine.headers,
      })
      expect(response.statusCode).toBe(200)
      return response.json<{
        data: Array<{ id: string }>
        pageInfo: { nextCursor: string | null; hasMore: boolean }
      }>()
    }
    const first = await read()
    expect(first.data.map((row) => row.id)).toEqual(expected[endpoint]!.slice(0, 15))
    expect(first.pageInfo.hasMore).toBe(true)
    expect(first.pageInfo.nextCursor).toBeTruthy()
    const last = await read(first.pageInfo.nextCursor!)
    expect(last.data.map((row) => row.id)).toEqual(expected[endpoint]!.slice(15))
    expect(last.pageInfo).toEqual({ nextCursor: null, hasMore: false })
  })
})
