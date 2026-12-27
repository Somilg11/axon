import { expect, it } from 'vitest'
import { botTone, BOT_TONES } from '../src/lib/bot-tone'
import { cascadeSquares, sharePercent } from '../src/lib/cascade'
import { visibleState } from '../src/lib/data-state'
import { markEvidence } from '../src/lib/evidence'
import { tourSteps } from '../src/lib/tour-steps'

it('never exposes the internal key, which React would treat as an element key when spread', () => {
  const state = { key: 'ws:/tickets', data: [1], pending: false }
  expect(visibleState(state, 'ws:/tickets')).toEqual({ data: [1], pending: false })
  expect(visibleState(state, 'other:/tickets')).toEqual({})
})

it('scales squares to the limit without hiding a rare outcome', () => {
  expect(cascadeSquares([86, 24])).toEqual({ total: 110, per: 1, squares: [86, 24] })
  const large = cascadeSquares([11_999, 1])
  expect(large.per).toBe(100)
  expect(large.squares).toEqual([120, 1])
  expect(cascadeSquares([0, 0])).toEqual({ total: 0, per: 1, squares: [0, 0] })
  expect(sharePercent(0, 0)).toBe(0)
})

it('marks only the words an answer reused, and keeps the passage intact', () => {
  const passage = 'Pickup is at the front desk. Weather varies.'
  const parts = markEvidence(passage, 'Pickup: front desk')
  expect(parts.map((part) => part.text).join('')).toBe(passage)
  expect(parts.filter((part) => part.used).map((part) => part.text)).toEqual([
    'Pickup',
    'front',
    'desk',
  ])
})

it('gives a bot the same colour every time', () => {
  expect(botTone('bot_a')).toBe(botTone('bot_a'))
  expect(BOT_TONES).toContain(botTone(''))
})

it('tours real screens only: without a bot it never links to one', () => {
  expect(tourSteps().every((step) => !step.path.startsWith('/bots/'))).toBe(true)
  const paths = tourSteps({ id: 'bot_1', name: 'Basil' }).map((step) => step.path)
  expect(paths.filter((path) => path.startsWith('/bots/'))).toHaveLength(2)
})
