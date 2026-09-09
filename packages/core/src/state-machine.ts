/**
 * Guarded state machines.
 *
 * Phase 1 exists to build the world the agents will operate on *before* the
 * agents, and the substance of that world is its rules: an order cannot go from
 * DELIVERED back to CREATED, a refund cannot exceed what was captured, a
 * payment cannot be captured twice.
 *
 * Those rules live here rather than in route handlers for three reasons:
 *
 *   1. **One definition, many callers.** The HTTP API, the MCP gateway, and the
 *      orchestrator all mutate the same entities. A rule enforced in a handler
 *      is a rule the other two callers do not have.
 *   2. **The rule id is a product surface.** Every rejection carries a stable
 *      `rule` string that flows into `InvariantViolationError`, into the trace,
 *      and — from Phase 8 — into the policy engine's reasoning and the
 *      escalation packaging a human reads.
 *   3. **Enumerable.** `allowedFrom()` lets the API tell a caller what *is*
 *      possible, and lets the tool registry declare `update_order_status` with
 *      "allowed transitions only" (§5.4) without duplicating the table.
 *
 * A guard is separate from a transition on purpose: the transition map answers
 * "is this edge in the graph", the guard answers "given the world right now,
 * may we walk it". The first is static and testable in isolation; the second
 * needs context and is where the interesting bugs live.
 */
import { InvariantViolationError } from './errors.js'

/** Adjacency list. A state mapping to `[]` is terminal. */
export type TransitionMap<S extends string> = Readonly<Record<S, readonly S[]>>

/**
 * Returns `null` to permit, or a human-readable reason to reject.
 *
 * A string rather than a boolean because the reason is shown to a support agent
 * and, later, given to an LLM as evidence. "Refund window closed 12 days ago"
 * is actionable; `false` is not.
 */
export type Guard<C> = (context: C) => string | null

export interface GuardDefinition<S extends string, C> {
  /** Restrict to a specific edge. Omit `from` to guard every edge into `to`. */
  from?: S | readonly S[]
  to: S
  /** Stable, dot-scoped identifier, e.g. `order.cancel_after_shipment`. */
  rule: string
  check: Guard<C>
}

export interface StateMachineOptions<S extends string, C> {
  /** Used to scope rule ids and error messages, e.g. `order`. */
  name: string
  transitions: TransitionMap<S>
  guards?: readonly GuardDefinition<S, C>[]
}

export class StateMachine<S extends string, C = void> {
  readonly name: string
  private readonly transitions: TransitionMap<S>
  private readonly guards: readonly GuardDefinition<S, C>[]

  constructor(options: StateMachineOptions<S, C>) {
    this.name = options.name
    this.transitions = options.transitions
    this.guards = options.guards ?? []
  }

  /** States reachable from `state`, ignoring guards. */
  allowedFrom(state: S): readonly S[] {
    return this.transitions[state] ?? []
  }

  isTerminal(state: S): boolean {
    return this.allowedFrom(state).length === 0
  }

  /** Graph membership only. Use `assert` when context is available. */
  canTransition(from: S, to: S): boolean {
    return this.allowedFrom(from).includes(to)
  }

  /**
   * Throws `InvariantViolationError` unless the edge exists and every guard on
   * it permits. A no-op self-transition still throws: silently accepting one
   * hides an idempotency bug in the caller, which is exactly the class of bug
   * that later becomes a double refund.
   */
  assert(from: S, to: S, context: C): void {
    if (from === to) {
      throw new InvariantViolationError(
        `${this.name}.no_op_transition`,
        `${this.name} is already ${from}.`,
        { from, to },
      )
    }

    if (!this.canTransition(from, to)) {
      throw new InvariantViolationError(
        `${this.name}.illegal_transition`,
        `Cannot move ${this.name} from ${from} to ${to}.`,
        { from, to, allowed: this.allowedFrom(from) },
      )
    }

    for (const guard of this.guardsFor(from, to)) {
      const reason = guard.check(context)
      if (reason !== null) {
        throw new InvariantViolationError(guard.rule, reason, { from, to })
      }
    }
  }

  /**
   * Non-throwing form, for surfacing *why* an action is unavailable in a UI or
   * an approval card without provoking an exception per candidate action.
   */
  evaluate(from: S, to: S, context: C): { allowed: boolean; rule?: string; reason?: string } {
    try {
      this.assert(from, to, context)
      return { allowed: true }
    } catch (error) {
      if (error instanceof InvariantViolationError) {
        return { allowed: false, rule: error.rule, reason: error.message }
      }
      throw error
    }
  }

  private guardsFor(from: S, to: S): readonly GuardDefinition<S, C>[] {
    return this.guards.filter((guard) => {
      if (guard.to !== to) return false
      if (guard.from === undefined) return true
      return Array.isArray(guard.from)
        ? (guard.from as readonly S[]).includes(from)
        : guard.from === from
    })
  }
}
