/**
 * Circuit breaker (docs/axon.md §14.2).
 *
 * Guards every outbound dependency: LLM providers, enterprise APIs, MCP tool
 * targets. When a dependency is failing, continuing to call it burns latency
 * budget and makes the outage worse — the breaker converts a slow failure into
 * a fast one so the caller can fail over or degrade to L1 suggest-only.
 *
 * States: CLOSED → (failures ≥ threshold) → OPEN → (after resetTimeout)
 *         → HALF_OPEN → (probe succeeds ≥ successThreshold) → CLOSED
 *                     → (probe fails) → OPEN
 */
import { CircuitOpenError } from './errors.js'
import { type Clock, systemClock } from './time.js'

export type CircuitState = 'CLOSED' | 'OPEN' | 'HALF_OPEN'

export interface CircuitBreakerOptions {
  name: string
  failureThreshold?: number
  successThreshold?: number
  resetTimeoutMs?: number
  /** Rolling window for counting failures while CLOSED. */
  rollingWindowMs?: number
  /** Failures that should NOT count against the breaker (e.g. a 400). */
  isFailure?: (error: unknown) => boolean
  onStateChange?: (from: CircuitState, to: CircuitState, name: string) => void
  clock?: Clock
}

export class CircuitBreaker {
  private state: CircuitState = 'CLOSED'
  private failures: number[] = []
  private consecutiveSuccesses = 0
  private openedAt = 0

  private readonly name: string
  private readonly failureThreshold: number
  private readonly successThreshold: number
  private readonly resetTimeoutMs: number
  private readonly rollingWindowMs: number
  private readonly isFailure: (error: unknown) => boolean
  private readonly onStateChange?: (from: CircuitState, to: CircuitState, name: string) => void
  private readonly clock: Clock

  constructor(options: CircuitBreakerOptions) {
    this.name = options.name
    this.failureThreshold = options.failureThreshold ?? 5
    this.successThreshold = options.successThreshold ?? 2
    this.resetTimeoutMs = options.resetTimeoutMs ?? 30_000
    this.rollingWindowMs = options.rollingWindowMs ?? 60_000
    this.isFailure = options.isFailure ?? (() => true)
    this.onStateChange = options.onStateChange
    this.clock = options.clock ?? systemClock
  }

  get currentState(): CircuitState {
    this.maybeHalfOpen()
    return this.state
  }

  /** Observability hook — the Ops Console renders one row per breaker (§10.1). */
  snapshot() {
    return {
      name: this.name,
      state: this.currentState,
      failures: this.failures.length,
      consecutiveSuccesses: this.consecutiveSuccesses,
      reopensAt: this.state === 'OPEN' ? this.openedAt + this.resetTimeoutMs : null,
    }
  }

  async execute<T>(fn: () => Promise<T>): Promise<T> {
    this.maybeHalfOpen()
    if (this.state === 'OPEN') {
      throw new CircuitOpenError(this.name, this.openedAt + this.resetTimeoutMs)
    }
    try {
      const result = await fn()
      this.recordSuccess()
      return result
    } catch (error) {
      if (this.isFailure(error)) this.recordFailure()
      throw error
    }
  }

  private maybeHalfOpen(): void {
    if (this.state === 'OPEN' && this.clock.epochMs() - this.openedAt >= this.resetTimeoutMs) {
      this.transition('HALF_OPEN')
      this.consecutiveSuccesses = 0
    }
  }

  private recordSuccess(): void {
    if (this.state === 'HALF_OPEN') {
      this.consecutiveSuccesses++
      if (this.consecutiveSuccesses >= this.successThreshold) {
        this.failures = []
        this.transition('CLOSED')
      }
      return
    }
    this.failures = []
  }

  private recordFailure(): void {
    const now = this.clock.epochMs()
    if (this.state === 'HALF_OPEN') {
      this.openedAt = now
      this.transition('OPEN')
      return
    }
    this.failures.push(now)
    this.failures = this.failures.filter((at) => now - at <= this.rollingWindowMs)
    if (this.failures.length >= this.failureThreshold) {
      this.openedAt = now
      this.transition('OPEN')
    }
  }

  private transition(to: CircuitState): void {
    if (this.state === to) return
    const from = this.state
    this.state = to
    this.onStateChange?.(from, to, this.name)
  }
}

/** Named registry so the Ops Console can enumerate every breaker in a process. */
export class CircuitBreakerRegistry {
  private readonly breakers = new Map<string, CircuitBreaker>()

  get(name: string, options?: Omit<CircuitBreakerOptions, 'name'>): CircuitBreaker {
    const existing = this.breakers.get(name)
    if (existing) return existing
    const breaker = new CircuitBreaker({ name, ...options })
    this.breakers.set(name, breaker)
    return breaker
  }

  snapshotAll() {
    return [...this.breakers.values()].map((b) => b.snapshot())
  }
}

export const breakers = new CircuitBreakerRegistry()
