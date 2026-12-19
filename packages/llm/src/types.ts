/**
 * Provider-agnostic types.
 *
 * Nothing outside this package imports an `@ai-sdk/*` symbol. That is the whole
 * point: swapping a provider, adding a fourth, or stubbing one in a test is a
 * change here and nowhere else.
 */
import type { z } from 'zod'

export type ProviderName = 'anthropic' | 'openai' | 'google'

/** The six agent steps of docs/axon.md §4.4, each with its own cost/quality tradeoff. */
export type AgentStep =
  'triage' | 'investigation' | 'knowledge' | 'resolution' | 'verification' | 'qa'

export interface ModelRef {
  provider: ProviderName
  /** The provider's own model identifier, passed through verbatim. */
  model: string
  /** Recorded on every run so a regression is attributable (§4.4). */
  label: string
}

export interface TokenUsage {
  inputTokens: number
  outputTokens: number
  totalTokens: number
}

export interface LlmCallMetadata {
  provider: ProviderName
  model: string
  label: string
  step: AgentStep
  usage: TokenUsage
  costCredits: number
  latencyMs: number
  attempt: number
  /** Providers that failed before this one succeeded — the failover audit trail. */
  failedOver: Array<{ provider: ProviderName; model: string; reason: string }>
  promptVersion?: string
}

export interface GenerateOptions {
  step: AgentStep
  system: string
  prompt: string
  /** Versioned prompt artefact id. Recorded per run; never a string in a route handler (§4.3). */
  promptVersion?: string
  temperature?: number
  maxTokens?: number
  /** Hard per-call ceiling. Exceeding a budget escalates; it never "tries harder" (§4.3). */
  maxCostCredits?: number
  signal?: AbortSignal
  /** Overrides the routing table — per-tenant model choice (§4.4). */
  modelOverride?: ModelRef[]
}

export interface StructuredResult<T> {
  value: T
  metadata: LlmCallMetadata
}

export interface StructuredOptions<S extends z.ZodTypeAny> extends GenerateOptions {
  schema: S
  schemaName?: string
  schemaDescription?: string
}
