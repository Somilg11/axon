/**
 * Prometheus metrics — golden signals plus the agent-specific series that
 * docs/axon.md §20 calls for.
 *
 * Cardinality discipline: labels are bounded enumerations only. `org_id` is
 * deliberately NOT a label — a per-tenant time series per metric is how a
 * Prometheus instance dies. Per-tenant numbers come from the rollup tables,
 * which are built for exactly that (§11.3).
 */
import { Counter, Histogram, Registry, collectDefaultMetrics } from 'prom-client'

export const registry = new Registry()
collectDefaultMetrics({ register: registry, prefix: 'axon_' })

export const httpRequestDuration = new Histogram({
  name: 'axon_http_request_duration_seconds',
  help: 'HTTP request duration in seconds',
  labelNames: ['method', 'route', 'status'] as const,
  buckets: [0.005, 0.01, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
  registers: [registry],
})

export const runsTotal = new Counter({
  name: 'axon_runs_total',
  help: 'Agent runs by terminal state',
  labelNames: ['state', 'category'] as const,
  registers: [registry],
})

export const groundingFailuresTotal = new Counter({
  name: 'axon_grounding_failures_total',
  help: 'Knowledge drafts withheld because cited evidence could not support them',
  registers: [registry],
})

export const runDuration = new Histogram({
  name: 'axon_run_duration_seconds',
  help: 'End-to-end run duration',
  labelNames: ['category', 'outcome'] as const,
  buckets: [1, 5, 10, 30, 60, 120, 300, 900],
  registers: [registry],
})

export const llmCallDuration = new Histogram({
  name: 'axon_llm_call_duration_seconds',
  help: 'LLM call latency by provider and step',
  labelNames: ['provider', 'model', 'step', 'outcome'] as const,
  buckets: [0.1, 0.25, 0.5, 1, 2, 5, 10, 30, 60],
  registers: [registry],
})

export const llmTokensTotal = new Counter({
  name: 'axon_llm_tokens_total',
  help: 'LLM tokens consumed',
  labelNames: ['provider', 'model', 'step', 'direction'] as const,
  registers: [registry],
})

export const llmFailoverTotal = new Counter({
  name: 'axon_llm_failover_total',
  help: 'Provider failovers, by the provider that failed and the reason',
  labelNames: ['from_provider', 'to_provider', 'reason'] as const,
  registers: [registry],
})

export const toolCallsTotal = new Counter({
  name: 'axon_tool_calls_total',
  help: 'MCP tool calls by outcome',
  labelNames: ['tool', 'outcome', 'risk_class'] as const,
  registers: [registry],
})

export const policyDecisionsTotal = new Counter({
  name: 'axon_policy_decisions_total',
  help: 'Policy engine decisions',
  labelNames: ['decision', 'risk_class', 'category'] as const,
  registers: [registry],
})

export const circuitStateChanges = new Counter({
  name: 'axon_circuit_state_changes_total',
  help: 'Circuit breaker transitions',
  labelNames: ['dependency', 'from', 'to'] as const,
  registers: [registry],
})

export const authorizationDenialsTotal = new Counter({
  name: 'axon_authorization_denials_total',
  help: 'Deny-by-default authorization denials (bugs AND attacks live here)',
  labelNames: ['actor_type', 'resource'] as const,
  registers: [registry],
})

export async function metricsText(): Promise<string> {
  return registry.metrics()
}
