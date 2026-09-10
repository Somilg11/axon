/**
 * READ tools (§5.4).
 *
 * Safe by construction: no writes, no side effects. Every one of them is
 * available to the verification agent, because verification is defined as
 * re-reading the world independently (§4.2) — a verifier that cannot read is
 * not a verifier.
 *
 * These are also what the investigation agent lives on. The reference scenario
 * (§23.1) is solved entirely from `get_payment`, `get_order`, and
 * `check_webhook_status`; the diagnosis is noticing that the first two
 * disagree.
 */
import { z } from 'zod'
import { defineTool, type AgentRole, type ToolDefinition } from '../types.js'

const READ_TIMEOUT_MS = 4_000

/** Every agent that reads anything. Triage is added per-tool where relevant. */
const READERS: readonly AgentRole[] = [
  'investigation_agent',
  'resolution_agent',
  'verification_agent',
  'escalation_agent',
  'human_operator',
]

/**
 * Reads are audited only when they FAIL.
 *
 * Auditing every read would bury the writes that matter under noise. The one
 * exception is unmasking PII, which the service layer audits regardless of how
 * it was reached (§9.3) — so the guarantee does not depend on the caller.
 */
const READ_DEFAULTS = {
  kind: 'read',
  riskClass: 'READ_ONLY',
  timeoutMs: READ_TIMEOUT_MS,
  audit: 'on_failure',
} as const

export const getCustomer = defineTool({
  ...READ_DEFAULTS,
  name: 'get_customer',
  version: 1,
  description: 'Fetch a customer record. Contact details are redacted.',
  inputSchema: z.object({ customer_id: z.string() }).strict(),
  outputSchema: z.unknown(),
  authorization: { roles: ['triage_agent', ...READERS] },
  // Contact fields never reach a prompt: the model reasons about order status,
  // not about where someone lives. PII minimisation into prompts is the
  // highest-leverage privacy control in an LLM system (§13.2).
  redaction: ['email', 'phone', 'address'],
  execute: (context, args) => context.services.customers.detail(context.scope, args.customer_id),
})

export const getOrder = defineTool({
  ...READ_DEFAULTS,
  name: 'get_order',
  version: 1,
  description:
    'Fetch an order with its money aggregates. `capturedMinor` disagreeing with `status` is the signature of a failed webhook.',
  inputSchema: z.object({ order_id: z.string() }).strict(),
  outputSchema: z.unknown(),
  authorization: { roles: READERS },
  execute: (context, args) => context.services.orders.detail(context.scope, args.order_id),
})

export const getPayment = defineTool({
  ...READ_DEFAULTS,
  name: 'get_payment',
  version: 1,
  description: 'Fetch a payment with its transaction ledger.',
  inputSchema: z.object({ payment_id: z.string() }).strict(),
  outputSchema: z.unknown(),
  authorization: { roles: READERS },
  // Card data never enters a prompt or a log; tools return last four at most.
  redaction: ['cardLast4'],
  execute: (context, args) => context.services.payments.detail(context.scope, args.payment_id),
})

export const getRefund = defineTool({
  ...READ_DEFAULTS,
  name: 'get_refund',
  version: 1,
  description: 'Fetch a refund. Used to verify that a refund actually processed.',
  inputSchema: z.object({ refund_id: z.string() }).strict(),
  outputSchema: z.unknown(),
  authorization: { roles: READERS },
  execute: (context, args) => context.services.refunds.getOrThrow(context.scope, args.refund_id),
})

export const checkWebhookStatus = defineTool({
  ...READ_DEFAULTS,
  name: 'check_webhook_status',
  version: 1,
  description:
    'List provider webhook deliveries for a payment, with attempt counts and the last error.',
  inputSchema: z.object({ payment_id: z.string() }).strict(),
  outputSchema: z.unknown(),
  authorization: { roles: READERS },
  execute: (context, args) =>
    context.services.payments.listWebhooks(context.scope, args.payment_id),
})

export const getTicket = defineTool({
  ...READ_DEFAULTS,
  name: 'get_ticket',
  version: 1,
  description: 'Fetch a conversation with its messages. Message bodies are redacted.',
  inputSchema: z.object({ conversation_id: z.string() }).strict(),
  outputSchema: z.unknown(),
  authorization: { roles: ['triage_agent', 'knowledge_agent', ...READERS] },
  execute: (context, args) =>
    context.services.conversations.detail(context.scope, args.conversation_id),
})

export const listCustomerTickets = defineTool({
  ...READ_DEFAULTS,
  name: 'list_customer_tickets',
  version: 1,
  description:
    'List a customer’s conversations. Used for deduplication and repeat-contact detection.',
  inputSchema: z
    .object({
      customer_id: z.string(),
      limit: z.number().int().min(1).max(50).default(10),
    })
    .strict(),
  outputSchema: z.unknown(),
  authorization: { roles: ['triage_agent', ...READERS] },
  execute: (context, args) =>
    context.services.conversations.list(
      context.scope,
      { customerId: args.customer_id },
      { limit: args.limit },
    ),
})

export const readTools: ReadonlyArray<ToolDefinition<never, never>> = [
  getCustomer,
  getOrder,
  getPayment,
  getRefund,
  checkWebhookStatus,
  getTicket,
  listCustomerTickets,
] as unknown as ReadonlyArray<ToolDefinition<never, never>>
