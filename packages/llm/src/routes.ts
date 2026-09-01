/**
 * Per-step model routing (docs/axon.md §4.4, amended in docs/phases.md to all
 * three providers).
 *
 * Order IS the failover order. Read each row as: "first choice, then the
 * fallbacks in order, each from a DIFFERENT provider" — a fallback on the same
 * provider is not a fallback, because provider outages are correlated across
 * their own models.
 *
 * Cost shape: cheap models on the high-volume steps (triage, verification),
 * the expensive model only on resolution — the highest blast radius.
 */
import type { AgentStep, ModelRef } from './types.js'

const anthropic = (model: string, label: string): ModelRef => ({
  provider: 'anthropic',
  model,
  label,
})
const openai = (model: string, label: string): ModelRef => ({ provider: 'openai', model, label })
const google = (model: string, label: string): ModelRef => ({ provider: 'google', model, label })

export const ROUTES: Record<AgentStep, readonly ModelRef[]> = {
  // Highest volume in the system; classification against a tight schema.
  triage: [
    anthropic('claude-haiku-4-5-20251001', 'haiku-4.5'),
    google('gemini-2.0-flash', 'gemini-flash'),
    openai('gpt-4.1-mini', 'gpt-4.1-mini'),
  ],
  // Multi-step reasoning over tool results.
  investigation: [
    anthropic('claude-sonnet-5', 'sonnet-5'),
    openai('gpt-4.1', 'gpt-4.1'),
    google('gemini-1.5-pro', 'gemini-pro'),
  ],
  // Retrieval does the heavy lifting; the model only synthesises.
  knowledge: [anthropic('claude-sonnet-5', 'sonnet-5'), google('gemini-2.0-flash', 'gemini-flash')],
  // Highest blast radius — worth the tokens.
  resolution: [
    anthropic('claude-opus-5', 'opus-5'),
    openai('gpt-4.1', 'gpt-4.1'),
    google('gemini-1.5-pro', 'gemini-pro'),
  ],
  // Mechanical comparison against `expected_state_after`. Deliberately a
  // separate, cheaper model so a hallucinating resolver cannot also bless itself.
  verification: [
    anthropic('claude-haiku-4-5-20251001', 'haiku-4.5'),
    google('gemini-2.0-flash', 'gemini-flash'),
  ],
  // Offline, sampled, no latency constraint.
  qa: [anthropic('claude-opus-5', 'opus-5'), openai('gpt-4.1', 'gpt-4.1')],
}

export function routeFor(step: AgentStep, override?: readonly ModelRef[]): readonly ModelRef[] {
  return override && override.length > 0 ? override : ROUTES[step]
}
