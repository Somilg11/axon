/**
 * Cross-stitch patterns for the public page. Each one is a pure function from a grid
 * position to a thread colour, so the art scales by adding stitches, not by stretching.
 */
export const THREADS = {
  weave: '#24183f',
  night: '#2f1f55',
  dusk: '#432c78',
  violet: '#5f3fa6',
  iris: '#7d58c9',
  orchid: '#a17ce6',
  lilac: '#d3b5fc',
  pink: '#f2b6dc',
  moon: '#f7f0ff',
} as const

export type Thread = keyof typeof THREADS
export type Pattern = (col: number, row: number, cols: number, rows: number) => Thread | null

/** Stable noise in 0..1. The same stitch gets the same colour on every visit. */
export function noise(col: number, row: number, seed = 0) {
  let h =
    Math.imul(col + 101, 374761393) ^ Math.imul(row + 57, 668265263) ^ Math.imul(seed + 7, 69069)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

const SLOPE = ['orchid', 'iris', 'iris', 'violet', 'violet', 'dusk', 'dusk', 'night'] as const

/** Bright frayed edge, then lit ground, then shadow. `depth` counts stitches below the edge. */
function ground(depth: number, reach: number, n: number): Thread {
  if (depth < 1.3) return n < 0.36 ? 'pink' : n < 0.68 ? 'moon' : 'lilac'
  if (depth < 2.5) return n < 0.14 ? 'pink' : 'lilac'
  const shade = (depth - 2.5) / reach + (n - 0.5) * 0.24
  if (shade >= 1) return n > 0.93 ? 'night' : 'weave'
  return SLOPE[Math.max(0, Math.floor(shade * SLOPE.length))]!
}

/** Loose stitches that have come away from the edge. */
function sparks(height: number, col: number, row: number): Thread | null {
  const n = noise(col, row, 3)
  return n < 0.34 * Math.exp(-height / 2) ? (noise(col, row, 4) < 0.5 ? 'pink' : 'moon') : null
}

/** A shallow bowl with a lit lower lip. */
function crater(col: number, row: number, x: number, y: number, r: number): Thread | null {
  const d = Math.hypot(col - x, (row - y) * 1.2) / r
  if (d > 1) return null
  if (d > 0.68) return row > y ? 'orchid' : 'violet'
  return row > y ? 'violet' : 'dusk'
}

/** The hero: standing inside a lunar crater, looking across to its walls. */
export const valley: Pattern = (col, row, cols, rows) => {
  const t = Math.abs((col + 0.5) / cols - 0.5) * 2
  const edge = rows * 0.6 * (1 - t ** 1.45) + 2.4 + (noise(col, 0, 1) - 0.5) * 2.6
  const depth = row - edge
  if (depth < 0) return sparks(-depth, col, row)
  if (depth > 3) {
    const pit =
      crater(col, row, cols * 0.09, rows * 0.56, 3.2) ??
      crater(col, row, cols * 0.9, rows * 0.62, 3.8) ??
      crater(col, row, cols * 0.3, rows * 0.8, 2.5)
    if (pit) return pit
  }
  return ground(depth, rows * (0.36 + 0.34 * t), noise(col, row))
}

/** The closing horizon: a moon rising, lit along its rim. */
export const moonrise: Pattern = (col, row, cols, rows) => {
  const t = Math.abs((col + 0.5) / cols - 0.5) * 2
  const edge = 2 + rows * 0.24 * t ** 2 + (noise(col, 0, 5) - 0.5) * 2.4
  const depth = row - edge
  if (depth < 0) return depth > -2 ? sparks(-depth, col, row) : null
  return ground(depth, 2.5 + rows * 0.52 * t ** 1.5, noise(col, row, 6))
}

/** Frame behind the product window: shadow at the top, light gathering at the foot. */
export const curtain: Pattern = (col, row, _cols, rows) => {
  const n = noise(col, row, 8)
  const climb = row / rows + (n - 0.5) * 0.16
  if (climb < 0.14) return n < 0.25 ? 'night' : 'weave'
  if (climb < 0.36) return n < 0.5 ? 'dusk' : 'night'
  if (climb < 0.62) return n < 0.5 ? 'violet' : 'iris'
  if (climb < 0.8) return n < 0.5 ? 'orchid' : 'lilac'
  return n < 0.2 ? null : n < 0.6 ? 'pink' : 'moon'
}

/** Hangs from the top of a dark card. */
export const canopy: Pattern = (col, row, _cols, rows) => {
  const n = noise(col, row, 9)
  if (row < 2 && n < 0.4) return null
  return ground(row - noise(col, 0, 10) * 2.4, rows * 0.55, noise(col, row, 11))
}

/** The same ground, frayed at the top so it can break out of its card. */
export const ridge: Pattern = (col, row, _cols, rows) => {
  const depth = row - noise(col, 0, 12) * 2.2
  return depth < 0 ? null : ground(depth, rows * 0.62, noise(col, row, 13))
}

/** Dark thread draining into a light card, for the inverted edge. */
export const fringe: Pattern = (col, row, _cols, rows) => {
  const depth = rows - 1 - noise(col, 0, 14) * 2.2 - row
  if (depth < 0) return null
  const n = noise(col, row, 15)
  if (depth < 1.2) return n < 0.6 ? 'pink' : 'lilac'
  if (depth < 2.4) return n < 0.5 ? 'orchid' : 'lilac'
  if (depth < 4) return n < 0.5 ? 'iris' : 'violet'
  return n < 0.6 ? 'dusk' : 'violet'
}

/** Loose questions on the left are drawn into lanes, and the lanes into a full moon. */
export const flow: Pattern = (col, row, cols, rows) => {
  const n = noise(col, row, 16)
  const x = (col + 0.5) / cols
  const mid = (rows - 1) / 2
  const moon = Math.hypot(col - cols * 0.82, row - mid)
  const radius = Math.min(rows * 0.46, cols * 0.14)
  if (moon < radius) {
    if (moon < radius * 0.52) return 'night'
    const light = (col - cols * 0.82 - (row - mid)) / radius + (n - 0.5) * 0.7
    return light > 0.95 ? 'moon' : light > 0.45 ? 'lilac' : light > -0.3 ? 'orchid' : 'iris'
  }
  if (x > 0.38 && x < 0.82) {
    const lane = (row - mid + 6.5) % 4
    const inside = lane >= 0 && lane < 2 && row - mid <= 7.5
    if (inside && n < 0.5 + x * 0.62)
      return x > 0.62 ? (n < 0.3 ? 'orchid' : 'iris') : n < 0.4 ? 'violet' : 'dusk'
  }
  if (x < 0.36 && n < 0.17)
    return n < 0.03 ? 'pink' : n < 0.07 ? 'lilac' : n < 0.12 ? 'iris' : 'dusk'
  return 'weave'
}
