/** UTC dates come from the server's bounded window, never the viewer's timezone or clock. */
export function calendarLayout(days: ReadonlyArray<{ day: string; messages: number }>) {
  const offset = days[0] ? new Date(days[0].day + 'T00:00:00Z').getUTCDay() : 0
  const weeks = Math.ceil((offset + days.length) / 7)
  const max = Math.max(0, ...days.map((day) => day.messages))
  return {
    offset,
    weeks,
    max,
    level: (count: number) =>
      count === 0 ? 0 : Math.min(4, Math.ceil((count / Math.max(1, max)) * 4)),
  }
}
/** Roving focus follows calendar weeks horizontally and days vertically, with bounded Home/End movement. */
export function calendarMove(
  index: number,
  key: string,
  length: number,
  offset: number,
  control = false,
) {
  let next = index
  if (key === 'ArrowRight') next += 7
  if (key === 'ArrowLeft') next -= 7
  if (key === 'ArrowDown') next += 1
  if (key === 'ArrowUp') next -= 1
  const row = (index + offset) % 7
  const first = row >= offset ? row - offset : row - offset + 7
  if (key === 'Home') next = control ? 0 : first
  if (key === 'End') next = control ? length - 1 : first + Math.floor((length - 1 - first) / 7) * 7
  return Math.max(0, Math.min(length - 1, next))
}
export function profileInitials(name: string) {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((word) => word[0])
      .join('')
      .toUpperCase() || '?'
  )
}
