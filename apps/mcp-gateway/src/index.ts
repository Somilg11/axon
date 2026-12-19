/**
 * MCP Gateway — the security boundary (docs/axon.md §5).
 *
 * PHASE 0 SCOPE: process skeleton only.
 *
 * When Phase 3 fills this in, the execution pipeline runs in exactly this order
 * and no step is optional:
 *   authenticate → authorize → validate schema → evaluate constraints against
 *   LIVE state → policy check → rate limit → deduplicate on idempotency key →
 *   execute with timeout + breaker → redact → audit → emit telemetry.
 *
 * The ordering is the design. Constraints are evaluated against live state
 * rather than against what the agent claimed, because the agent's claim is
 * exactly what an injected prompt controls (§5.5).
 */
// Side-effect import, deliberately first — see apps/api/src/instrumentation.ts.
import './instrumentation.js'
import { runService } from './service.js'

void runService()
