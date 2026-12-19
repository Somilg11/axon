/**
 * Retry with full-jitter exponential backoff.
 *
 * Non-negotiable rule from docs/axon.md §14.2: retry only what is idempotent.
 * A blind retry on a non-idempotent write is how you double-refund a customer,
 * so `isRetryable` defaults to CLOSED — the caller must opt a failure in.
 */
import { type Clock, systemClock } from './time.js'
import { isAppError } from './errors.js'

export interface RetryOptions {
  maxAttempts?: number
  baseDelayMs?: number
  maxDelayMs?: number
  /** Deciding predicate. Default: only `AppError.retryable === true`. */
  isRetryable?: (error: unknown, attempt: number) => boolean
  onRetry?: (error: unknown, attempt: number, delayMs: number) => void
  signal?: AbortSignal
  clock?: Clock
}

const DEFAULTS = { maxAttempts: 3, baseDelayMs: 100, maxDelayMs: 10_000 }

export function defaultIsRetryable(error: unknown): boolean {
  return isAppError(error) ? error.retryable : false
}

/**
 * Full jitter (AWS architecture blog): `random(0, min(cap, base * 2^attempt))`.
 * Equal jitter and decorrelated jitter both leave more correlation between
 * clients; full jitter spreads a thundering herd best after a provider outage.
 */
export function backoffDelay(attempt: number, baseDelayMs: number, maxDelayMs: number): number {
  const exponential = Math.min(maxDelayMs, baseDelayMs * 2 ** attempt)
  return Math.floor(Math.random() * exponential)
}

export async function retry<T>(
  fn: (attempt: number) => Promise<T>,
  options: RetryOptions = {},
): Promise<T> {
  const maxAttempts = options.maxAttempts ?? DEFAULTS.maxAttempts
  const baseDelayMs = options.baseDelayMs ?? DEFAULTS.baseDelayMs
  const maxDelayMs = options.maxDelayMs ?? DEFAULTS.maxDelayMs
  const isRetryable = options.isRetryable ?? defaultIsRetryable
  const clock = options.clock ?? systemClock

  let lastError: unknown
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    options.signal?.throwIfAborted()
    try {
      return await fn(attempt)
    } catch (error) {
      lastError = error
      const isLast = attempt === maxAttempts - 1
      if (isLast || !isRetryable(error, attempt)) throw error
      const delayMs = backoffDelay(attempt, baseDelayMs, maxDelayMs)
      options.onRetry?.(error, attempt, delayMs)
      await clock.sleep(delayMs, options.signal)
    }
  }
  throw lastError
}
