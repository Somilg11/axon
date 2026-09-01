/**
 * Injectable clock.
 *
 * Nothing in AXON calls `Date.now()` directly. Deadlines, budgets, SLA timers,
 * retention windows, and rate limits are all time-dependent, and a test that
 * cannot control time either sleeps (slow) or is flaky (worse).
 */
export interface Clock {
  now(): Date
  epochMs(): number
  sleep(ms: number, signal?: AbortSignal): Promise<void>
}

export const systemClock: Clock = {
  now: () => new Date(),
  epochMs: () => Date.now(),
  sleep: (ms, signal) =>
    new Promise((resolve, reject) => {
      if (signal?.aborted) return reject(new DOMException('Aborted', 'AbortError'))
      const timer = setTimeout(resolve, ms)
      signal?.addEventListener(
        'abort',
        () => {
          clearTimeout(timer)
          reject(new DOMException('Aborted', 'AbortError'))
        },
        { once: true },
      )
    }),
}

/** Deterministic clock for tests. `advance()` resolves pending sleeps. */
export class TestClock implements Clock {
  private current: number
  private pending: Array<{ at: number; resolve: () => void }> = []

  constructor(start: Date | number = 0) {
    this.current = typeof start === 'number' ? start : start.getTime()
  }

  now(): Date {
    return new Date(this.current)
  }

  epochMs(): number {
    return this.current
  }

  sleep(ms: number): Promise<void> {
    return new Promise((resolve) => this.pending.push({ at: this.current + ms, resolve }))
  }

  advance(ms: number): void {
    this.current += ms
    const due = this.pending.filter((p) => p.at <= this.current)
    this.pending = this.pending.filter((p) => p.at > this.current)
    for (const p of due) p.resolve()
  }
}

export const SECOND = 1_000
export const MINUTE = 60 * SECOND
export const HOUR = 60 * MINUTE
export const DAY = 24 * HOUR
