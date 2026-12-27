import { expect, it } from 'vitest'
import { sharePercent } from '../src/lib/cascade'
import { beginLoad, visibleState } from '../src/lib/data-state'
import { markEvidence } from '../src/lib/evidence'
import { tourSteps } from '../src/lib/tour-steps'

it('never exposes the internal key, which React would treat as an element key when spread', () => {
  const state = { key: 'ws:/tickets', data: [1], pending: false }
  expect(visibleState(state, 'ws:/tickets')).toEqual({ data: [1], pending: false })
  expect(visibleState(state, 'other:/tickets')).toEqual({})
})

it('shows a cached answer only while the same request refreshes', () => {
  expect(beginLoad({ key: 'ws:/a', data: 1 }, 'ws:/b', 2)).toEqual({
    key: 'ws:/b',
    data: 2,
    pending: true,
  })
  expect(beginLoad({ key: 'ws:/a', data: 1 }, 'ws:/b').data).toBeUndefined()
})

it('reads an empty period as zero, not as a division error', () => {
  expect(sharePercent(0, 0)).toBe(0)
  expect(sharePercent(86, 110)).toBe(78)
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

it('tours real screens only: without a bot it never links to one', () => {
  expect(tourSteps().every((step) => !step.path.startsWith('/bots/'))).toBe(true)
  const paths = tourSteps({ id: 'bot_1', name: 'Basil' }).map((step) => step.path)
  expect(paths.filter((path) => path.startsWith('/bots/'))).toHaveLength(2)
})
