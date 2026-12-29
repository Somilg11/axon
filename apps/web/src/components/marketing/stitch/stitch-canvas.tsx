'use client'

import { useEffect, useRef } from 'react'
import * as patterns from './patterns'
import { THREADS, noise, type Pattern, type Thread } from './patterns'

type PatternName = 'valley' | 'moonrise' | 'curtain' | 'canopy' | 'ridge' | 'fringe' | 'flow'

const SEW_MS = 1100

/** One padded stitch per colour, drawn once and stamped everywhere. */
function threadSprites(cell: number, ratio: number) {
  const size = Math.ceil(cell * ratio)
  const sprites = new Map<Thread, HTMLCanvasElement>()
  for (const [name, color] of Object.entries(THREADS) as [Thread, string][]) {
    const sprite = document.createElement('canvas')
    sprite.width = sprite.height = size
    const pen = sprite.getContext('2d')
    if (!pen) continue
    const a = size * 0.21
    const b = size - a
    const line = (
      x1: number,
      y1: number,
      x2: number,
      y2: number,
      width: number,
      stroke: string,
    ) => {
      pen.beginPath()
      pen.lineCap = 'round'
      pen.lineWidth = size * width
      pen.strokeStyle = stroke
      pen.moveTo(x1, y1)
      pen.lineTo(x2, y2)
      pen.stroke()
    }
    const drop = size * 0.05
    // Under thread, its shadow, then the thread crossing over it with a lit side.
    line(a, a + drop, b, b + drop, 0.25, '#0a051a66')
    line(a, a, b, b, 0.23, color)
    line(a, a, b, b, 0.23, '#12082e38')
    line(a, b + drop, b, a + drop, 0.27, '#0a051a59')
    line(a, b, b, a, 0.23, color)
    // Shadowed ground stays matte, so text can sit on it.
    if (name !== 'weave' && name !== 'night') line(a, b - drop, b - drop, a, 0.06, '#ffffff3d')
    sprites.set(name, sprite)
  }
  return sprites
}

/** Samples a word set in the page typeface and returns which stitches it covers. */
function wordPattern(word: string, cols: number, rows: number, family: string): Pattern {
  const canvas = document.createElement('canvas')
  canvas.width = cols
  canvas.height = rows
  const pen = canvas.getContext('2d', { willReadFrequently: true })
  if (!pen) return () => null
  pen.font = `600 100px ${family}`
  pen.letterSpacing = '5px'
  const box = pen.measureText(word)
  const width = box.actualBoundingBoxLeft + box.actualBoundingBoxRight
  // Cut at the baseline, or round letters leave a stray stitch below the word.
  const height = box.actualBoundingBoxAscent
  pen.scale(cols / width, rows / height)
  pen.fillText(word, box.actualBoundingBoxLeft, box.actualBoundingBoxAscent)
  const { data } = pen.getImageData(0, 0, cols, rows)
  return (col, row) => {
    if (data[(row * cols + col) * 4 + 3]! < 120) return null
    const n = noise(col, row, 20)
    const fall = row / rows + (n - 0.5) * 0.2
    if (fall < 0.16) return n < 0.5 ? 'pink' : 'moon'
    if (fall < 0.36) return n < 0.12 ? 'pink' : 'lilac'
    return fall < 0.62 ? 'orchid' : fall < 0.85 ? 'iris' : 'violet'
  }
}

/**
 * Decorative stitched art that fills its parent. It sews itself in once when it scrolls
 * into view, then stops. Visitors who ask for less motion get the finished piece.
 */
export function StitchCanvas({
  pattern,
  word,
  cell: fullCell = 24,
  className,
}: {
  pattern?: PatternName
  word?: string
  cell?: number
  className?: string | undefined
}) {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current
    const pen = canvas?.getContext('2d')
    if (!canvas || !pen) return
    let frame = 0
    let sewn = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let visible = false
    let live = true

    const draw = () => {
      cancelAnimationFrame(frame)
      const { width, height } = canvas.getBoundingClientRect()
      if (!width || !height || !live) return
      // A word needs enough stitches to stay legible on a phone.
      const cell = word && width < 560 ? Math.ceil(fullCell / 2) : fullCell
      const ratio = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = Math.round(width * ratio)
      canvas.height = Math.round(height * ratio)
      const cols = word ? Math.floor(width / cell) : Math.ceil(width / cell)
      const rows = word ? Math.floor(height / cell) : Math.ceil(height / cell)
      if (cols < 1 || rows < 1) return
      const sprites = threadSprites(cell, ratio)
      const at = word
        ? wordPattern(word, cols, rows, getComputedStyle(canvas).fontFamily)
        : patterns[pattern ?? 'valley']
      const stitches: { x: number; y: number; thread: Thread; due: number }[] = []
      for (let row = 0; row < rows; row++) {
        for (let col = 0; col < cols; col++) {
          const thread = at(col, row, cols, rows)
          if (!thread) continue
          const due = (1 - row / rows) * 0.62 + noise(col, row, 30) * 0.38
          stitches.push({ x: col * cell * ratio, y: row * cell * ratio, thread, due })
        }
      }
      stitches.sort((a, b) => a.due - b.due)
      let next = 0
      const sewUntil = (progress: number) => {
        for (; next < stitches.length && stitches[next]!.due <= progress; next++) {
          const { x, y, thread } = stitches[next]!
          const sprite = sprites.get(thread)
          if (sprite) pen.drawImage(sprite, Math.round(x), Math.round(y))
        }
      }
      if (sewn) return sewUntil(1)
      const start = performance.now()
      const step = (now: number) => {
        const progress = Math.min(1, (now - start) / SEW_MS)
        sewUntil(progress)
        if (progress < 1) frame = requestAnimationFrame(step)
        else sewn = true
      }
      frame = requestAnimationFrame(step)
    }

    const resize = new ResizeObserver(() => {
      if (visible) draw()
    })
    const enter = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting || visible) return
        visible = true
        enter.disconnect()
        const family = getComputedStyle(canvas).fontFamily
        // A word is sampled from the typeface, so the typeface has to be there first.
        if (word) void document.fonts.load(`600 100px ${family}`).then(() => resize.observe(canvas))
        else resize.observe(canvas)
      },
      { rootMargin: '80px' },
    )
    enter.observe(canvas)
    return () => {
      live = false
      cancelAnimationFrame(frame)
      resize.disconnect()
      enter.disconnect()
    }
  }, [pattern, word, fullCell])

  return <canvas ref={ref} aria-hidden="true" className={className} />
}
