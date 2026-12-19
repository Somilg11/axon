import { expect, it } from 'vitest'
import { calendarLayout, calendarMove, profileInitials } from '../src/lib/usage-calendar'

it('uses server UTC dates across year and leap-day boundaries with relative count intensity', () => {
  const rows = [
    { day: '2024-02-28', messages: 0 },
    { day: '2024-02-29', messages: 2 },
    { day: '2024-03-01', messages: 8 },
  ]
  const layout = calendarLayout(rows)
  expect(layout.offset).toBe(3)
  expect(layout.weeks).toBe(1)
  expect(rows.map((row) => layout.level(row.messages))).toEqual([0, 1, 4])
  expect(calendarLayout([{ day: '2025-01-01', messages: 0 }]).max).toBe(0)
  expect(calendarLayout([]).weeks).toBe(0)
})
it('moves by calendar days and weeks, retains weekdays for Home/End, and clamps the window', () => {
  expect(calendarMove(100, 'ArrowRight', 365, 3)).toBe(107)
  expect(calendarMove(100, 'ArrowUp', 365, 3)).toBe(99)
  expect(calendarMove(100, 'Home', 365, 3)).toBe(2)
  expect(calendarMove(100, 'End', 365, 3)).toBe(359)
  expect(calendarMove(100, 'Home', 365, 3, true)).toBe(0)
  expect(calendarMove(100, 'End', 365, 3, true)).toBe(364)
  expect(calendarMove(364, 'ArrowRight', 365, 3)).toBe(364)
  expect(calendarMove(0, 'ArrowLeft', 365, 3)).toBe(0)
  expect(profileInitials('  Ada Lovelace ')).toBe('AL')
})
