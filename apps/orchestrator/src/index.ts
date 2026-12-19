/**
 * Orchestrator worker — the durable agent runtime (docs/axon.md §3.3, §4.1).
 *
 * PHASE 0 SCOPE: process skeleton only — configuration, telemetry, health, and
 * a bounded graceful shutdown. The run state machine, step persistence,
 * budgets, interrupts, and kill switches land in Phase 9; the agents that drive
 * it land in Phases 5–8.
 *
 * Why the skeleton exists now: shutdown semantics are the hard part of a
 * durable worker and are almost impossible to retrofit. A worker that dies
 * mid-step without committing its step row re-executes a completed write on
 * restart — which, for `create_refund`, means refunding a customer twice.
 */
// Side-effect import, deliberately first — see apps/api/src/instrumentation.ts.
import './instrumentation.js'
import { runService } from './service.js'

void runService()
