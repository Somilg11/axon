/** Linear UTC-day coordinates preserve observed values. A single day is centered; zero remains on the baseline. */
export function activityPoints(
  rows: ReadonlyArray<{ day: string; messages: number }>,
  width = 640,
) {
  const max = Math.max(1, ...rows.map((row) => row.messages))
  const left = 42,
    right = width - 20,
    top = 16,
    bottom = 180
  return {
    max,
    left,
    right,
    top,
    bottom,
    points: rows.map((row, i) => ({
      ...row,
      x: rows.length === 1 ? (left + right) / 2 : left + (i * (right - left)) / (rows.length - 1),
      y: bottom - (row.messages / max) * (bottom - top),
    })),
  }
}
