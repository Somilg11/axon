/**
 * What a tool IS (docs/axon.md §5.2).
 *
 * Every tool is declarative and versioned. The declaration is not documentation
 * that sits beside the code — it is the thing the gateway executes, and CI
 * refuses to build a registry whose declarations are incomplete.
 *
 * The shape exists so that the dangerous properties cannot be forgotten:
 * a write with no compensation, a write with no verification, or a tool with no
 * audit setting are all unrepresentable-by-policy rather than merely discouraged.
 */
import type { z } from 'zod'
import type { TenantScope } from '@axon/db'
import type {
  ConversationService,
  CustomerService,
  KnowledgeService,
  OrderService,
  PaymentService,
  RefundService,
  ServiceContext,
} from '@axon/services'

/**
 * What a tool is allowed to touch.
 *
 * The service layer, and nothing else. Tools never receive a database handle,
 * never construct SQL, and never call a partner API directly (§5.1) — so every
 * invariant, audit write, and tenant scope in the service layer applies to an
 * agent exactly as it applies to a human.
 */
export interface ToolServices {
  context: ServiceContext
  customers: CustomerService
  orders: OrderService
  payments: PaymentService
  refunds: RefundService
  conversations: ConversationService
  knowledge: KnowledgeService
}

/** §7.1. Determines what the policy engine will permit, per tenant autonomy level. */
export type RiskClass =
  | 'READ_ONLY'
  | 'LOW_REVERSIBLE'
  | 'MEDIUM'
  | 'HIGH_IRREVERSIBLE'
  /** Reserved: anything not in the registry is treated as this and blocked. */
  | 'PROHIBITED'

export type ToolKind = 'read' | 'write' | 'control'

/** §8.3 — each agent is a principal with its own static grants. */
export const AGENT_ROLES = [
  'triage_agent',
  'investigation_agent',
  'knowledge_agent',
  'resolution_agent',
  'escalation_agent',
  'verification_agent',
  /** Humans and the HTTP API acting through the same gateway. */
  'human_operator',
] as const

export type AgentRole = (typeof AGENT_ROLES)[number]

/**
 * A constraint checked against the WORLD, not against the arguments.
 *
 * This is the distinction §5.3 step 4 turns on. An agent proposing
 * `create_refund` may assert anything it likes about the payment's status;
 * the constraint re-reads the payment and decides for itself. Prompt injection
 * can change what the model claims and cannot change what the database says.
 *
 * Returns null to permit, or a human-readable reason to reject.
 */
export interface Constraint<Args> {
  /** Stable, dot-scoped: `create_refund.payment_must_be_captured`. */
  rule: string
  check: (input: {
    args: Args
    scope: TenantScope
    services: ToolServices
  }) => Promise<string | null>
}

export interface RateLimitPolicy {
  /** Calls of this tool within a single run. The loop-protection bound (§7.6). */
  perRun?: number
  perCustomerDay?: number
  perTenantHour?: number
}

/**
 * How to prove the write happened (§4.2).
 *
 * `tool` is re-executed after the write and its result compared to `expect`.
 * A separate read is the only evidence that counts; the write's own return
 * value is the claim being checked, not the check.
 */
export interface VerificationSpec<Result> {
  tool: string
  /** Derives the verification tool's arguments from the write's result. */
  argsFrom: (result: Result) => Record<string, unknown>
  /** Path → expected value, compared against the verification tool's output. */
  expect: (result: Result) => Record<string, unknown>
}

export interface ApprovalSpec {
  /** Above these argument values, a human must approve regardless of confidence. */
  requiredAbove?: Record<string, number>
  /** Always requires approval, whatever the amounts. */
  always?: boolean
}

export interface ToolExecutionContext {
  scope: TenantScope
  services: ToolServices
  /** Present when an agent is calling; absent for a human through the API. */
  runId?: string
  stepId?: string
  actor: { type: 'USER' | 'API_KEY' | 'AGENT' | 'SYSTEM'; id: string }
  requestId?: string
}

export interface ToolDefinition<Schema extends z.ZodTypeAny = z.ZodTypeAny, Result = unknown> {
  name: string
  /** Bumped on any breaking change to arguments or semantics. Recorded per call. */
  version: number
  description: string
  kind: ToolKind
  riskClass: RiskClass

  /**
   * Strict schema: unknown fields are rejected rather than stripped.
   *
   * §5.3 step 3 calls this out specifically — silently dropping an unexpected
   * field is a common injection vector, because it lets an attacker smuggle a
   * parameter past validation and into a downstream system that does read it.
   */
  inputSchema: Schema
  outputSchema: z.ZodTypeAny

  /** Evaluated against live state before execution. */
  constraints?: ReadonlyArray<Constraint<z.infer<Schema>>>

  authorization: {
    /** Static. There is no runtime tool discovery and no way to widen this. */
    roles: readonly AgentRole[]
  }

  rateLimit?: RateLimitPolicy

  /**
   * Which argument fields, with the run and step, form the idempotency key.
   * Required on writes: a retry must not double-apply.
   */
  idempotency?: { keyFrom: readonly string[] }

  /** The tool that undoes this one. Required on writes (§3.3). */
  compensation?: string

  /** How to prove it worked. Required on writes (§4.2). */
  verification?: VerificationSpec<Result>

  approval?: ApprovalSpec

  timeoutMs: number

  /** Result fields scrubbed before the value is returned to a caller. */
  redaction?: readonly string[]

  /** Writes are always audited; reads may opt in. */
  audit: 'always' | 'on_failure' | 'never'

  execute: (context: ToolExecutionContext, args: z.infer<Schema>) => Promise<Result>
}

/** Any tool, for registry storage where the generics cannot be preserved. */
export type AnyToolDefinition = ToolDefinition<z.ZodTypeAny, never>

/**
 * Declares a tool with its argument type inferred from the schema.
 *
 * A plain object literal would widen `execute`'s argument to `unknown` and push
 * every tool towards a cast — which defeats the point of the strict schema.
 */
export function defineTool<S extends z.ZodTypeAny, R>(
  definition: ToolDefinition<S, R>,
): ToolDefinition<S, R> {
  return definition
}

export const isWriteTool = (tool: { kind: ToolKind }): boolean => tool.kind === 'write'
