import { it, expect } from 'vitest'
import { botPath, parseBotPath, legacyBotSection } from '../src/lib/bot-routes'
import { activityPoints } from '../src/lib/activity-chart'
import { tourPosition } from '../src/lib/tour-position'
import { usageForBot } from '../src/lib/bot-usage'
import type { v1 } from '@axon/contracts'

it('keeps bot identity and sections in URLs with safe handling of unavailable paths', () => {
  expect(parseBotPath(botPath('first', 'usage'))).toEqual({ id: 'first', section: 'usage' })
  expect(parseBotPath('/bots/second/playground')).toEqual({ id: 'second', section: 'playground' })
  expect(parseBotPath('/bots')).toBeNull()
  expect(parseBotPath('/bots/%E0/integration')).toBeNull()
  expect(parseBotPath('/bots/first/unknown')).toBeNull()
  expect(legacyBotSection('Usage')).toBe('usage')
  expect(legacyBotSection(undefined)).toBe('integration')
})
it('centers one-day observations and keeps all-zero activity on the baseline', () => {
  const single = activityPoints([{ day: '2026-01-01', messages: 3 }])
  expect(single.points[0]!.x).toBe((single.left + single.right) / 2)
  expect(single.points[0]!.y).toBe(single.top)
  const zeros = activityPoints([
    { day: '2026-01-01', messages: 0 },
    { day: '2026-01-02', messages: 0 },
  ])
  expect(zeros.points.every((point) => point.y === zeros.bottom)).toBe(true)
  expect(zeros.points.map((point) => point.messages)).toEqual([0, 0])
  const real = activityPoints([
    { day: 'a', messages: 2 },
    { day: 'b', messages: 8 },
  ])
  expect((real.bottom - real.points[0]!.y) / (real.bottom - real.points[1]!.y)).toBe(0.25)
})
it('places the card outside a wide chart when space exists, with a clamped compact fallback', () => {
  const rect = { left: 40, top: 100, width: 700, height: 220 }
  const card = { width: 360, height: 250 }
  const placed = tourPosition(rect, { width: 1400, height: 900 }, card)
  expect(placed.mode).toBe('right')
  expect(placed.left).toBeGreaterThan(rect.left + rect.width)
  const fallback = tourPosition(
    { left: 8, top: 8, width: 374, height: 380 },
    { width: 390, height: 400 },
    card,
  )
  expect(fallback.mode).toBe('bottom')
  expect(fallback.left).toBeGreaterThanOrEqual(16)
  expect(fallback.left + fallback.width).toBeLessThanOrEqual(374)
  expect(fallback.top + card.height).toBeLessThanOrEqual(384)
})
it('never includes another bot’s usage or unknown costs in the selected bot', () => {
  const zero = {
    messages: 0,
    answered: 0,
    handoffs: 0,
    failures: 0,
    limited: 0,
    quota: 0,
    attempts: 0,
    fallbacks: 0,
    input: 0,
    output: 0,
    total: 0,
    usd: 0,
  }
  const data: v1.bots.Usage = {
    all: zero,
    groups: [
      { ...zero, botId: 'a', name: 'A', source: 'Integration', messages: 2, answered: 2 },
      {
        ...zero,
        botId: 'b',
        name: 'B',
        source: 'Playground',
        messages: 9,
        handoffs: 9,
        total: null,
        usd: null,
      },
    ],
  }
  expect(usageForBot(data, 'a')).toMatchObject({
    all: { messages: 2, answered: 2, handoffs: 0, total: 0, usd: 0 },
    groups: [{ botId: 'a' }],
  })
  expect(usageForBot(data, 'b').all.total).toBeNull()
  expect(usageForBot(data, 'missing').all.messages).toBe(0)
})
