/**
 * WRITE tools (§5.4).
 *
 * Everything dangerous about this system passes through here, so each
 * declaration carries four things the registry validator refuses to build
 * without: an idempotency key, a compensating action, a verification, and
 * `audit: 'always'`.
 *
 * The constraints are the part worth reading closely. Every one of them
 * re-reads the world rather than trusting an argument. That is what makes
 * §5.5's claim true — a prompt can change what the model asks for, and cannot
 * change what the database says when the gateway checks.
 */
import { z } from 'zod'
import { defineTool, type ToolDefinition } from '../types.js'

const WRITE_TIMEOUT_MS = 8_000

export const retryPaymentWebhook = defineTool({
  name: 'retry_payment_webhook',
  version: 1,
  kind: 'write',
  // Reversible: the order transition it causes can be moved back. Nothing
  // leaves the system and no money moves.
  riskClass: 'LOW_REVERSIBLE',
  description:
    'Replay a failed provider webhook so a stranded order can catch up. The remedy for §23.1.',
  inputSchema: z.object({ payment_id: z.string() }).strict(),
  outputSchema: z.unknown(),
  authorization: { roles: ['resolution_agent', 'human_operator'] },
  constraints: [
    {
      // The invariant that stops "retry the webhook" becoming "confirm orders
      // nobody paid for". Checked against the ledger, not against the agent's
      // belief about the payment.
      rule: 'retry_payment_webhook.requires_captured_payment',
      check: async ({ args, scope, services }) => {
        const payment = await services.payments.detail(scope, args.payment_id)
        const order = await services.orders.detail(scope, payment.orderId)
        return payment.capturedMinor >= order.amountMinor
          ? null
          : `Payment has captured ${payment.capturedMinor} of ${order.amountMinor} minor units.`
      },
    },
  ],
  rateLimit: { perRun: 1, perCustomerDay: 5, perTenantHour: 200 },
  idempotency: { keyFrom: ['payment_id'] },
  // The write it makes is an order transition, so the inverse is to move the
  // order back.
  compensation: 'update_order_status',
  verification: {
    tool: 'get_order',
    argsFrom: (result) => ({ order_id: (result as { orderId?: string }).orderId }),
    expect: (result) => ({ status: (result as { orderStatusAfter: string }).orderStatusAfter }),
  },
  timeoutMs: WRITE_TIMEOUT_MS,
  audit: 'always',
  execute: async (context, args) => {
    const payment = await context.services.payments.getOrThrow(context.scope, args.payment_id)
    const result = await context.services.payments.retryWebhook(context.scope, args.payment_id, {
      actor: context.actor,
      ...(context.runId ? { runId: context.runId } : {}),
      ...(context.requestId ? { requestId: context.requestId } : {}),
    })
    return { ...result, orderId: payment.orderId }
  },
})

export const updateOrderStatus = defineTool({
  name: 'update_order_status',
  version: 1,
  kind: 'write',
  riskClass: 'LOW_REVERSIBLE',
  description:
    'Move an order through its state machine. Illegal transitions are rejected by the domain guard.',
  inputSchema: z
    .object({
      order_id: z.string(),
      status: z.enum([
        'PAYMENT_PENDING',
        'CONFIRMED',
        'PACKED',
        'SHIPPED',
        'DELIVERED',
        'CANCELLED',
      ]),
      reason: z.string().max(500).optional(),
    })
    .strict(),
  outputSchema: z.unknown(),
  authorization: { roles: ['resolution_agent', 'human_operator'] },
  constraints: [
    {
      // The transition graph is the authority. Asking it here, before
      // execution, turns a 422 mid-write into a refusal with a reason the
      // agent can act on.
      rule: 'update_order_status.transition_must_be_legal',
      check: async ({ args, scope, services }) => {
        const order = await services.orders.detail(scope, args.order_id)
        return order.allowedTransitions.includes(args.status)
          ? null
          : `Cannot move order from ${order.status} to ${args.status}. Legal: ${order.allowedTransitions.join(', ')}.`
      },
    },
  ],
  rateLimit: { perRun: 3, perTenantHour: 500 },
  idempotency: { keyFrom: ['order_id', 'status'] },
  // Its own inverse: the compensating call is this tool with the prior status.
  compensation: 'update_order_status',
  verification: {
    tool: 'get_order',
    argsFrom: (result) => ({ order_id: (result as { id: string }).id }),
    expect: (result) => ({ status: (result as { status: string }).status }),
  },
  timeoutMs: WRITE_TIMEOUT_MS,
  audit: 'always',
  execute: (context, args) =>
    context.services.orders.updateStatus(context.scope, args.order_id, args.status, {
      ...(args.reason ? { reason: args.reason } : {}),
      actor: context.actor,
      ...(context.requestId ? { requestId: context.requestId } : {}),
    }),
})

export const updateTicket = defineTool({
  name: 'update_ticket',
  version: 1,
  kind: 'write',
  riskClass: 'LOW_REVERSIBLE',
  description: 'Change a conversation’s status. Reopening is a modelled transition.',
  inputSchema: z
    .object({
      conversation_id: z.string(),
      status: z.enum(['OPEN', 'PENDING', 'AWAITING_CUSTOMER', 'RESOLVED', 'CLOSED']),
    })
    .strict(),
  outputSchema: z.unknown(),
  authorization: { roles: ['resolution_agent', 'escalation_agent', 'human_operator'] },
  constraints: [
    {
      rule: 'update_ticket.transition_must_be_legal',
      check: async ({ args, scope, services }) => {
        const conversation = await services.conversations.detail(scope, args.conversation_id)
        return conversation.allowedTransitions.includes(args.status)
          ? null
          : `Cannot move conversation from ${conversation.status} to ${args.status}.`
      },
    },
  ],
  rateLimit: { perRun: 5, perTenantHour: 1000 },
  idempotency: { keyFrom: ['conversation_id', 'status'] },
  compensation: 'update_ticket',
  verification: {
    tool: 'get_ticket',
    argsFrom: (result) => ({ conversation_id: (result as { id: string }).id }),
    expect: (result) => ({ status: (result as { status: string }).status }),
  },
  timeoutMs: WRITE_TIMEOUT_MS,
  audit: 'always',
  execute: (context, args) =>
    context.services.conversations.updateStatus(context.scope, args.conversation_id, args.status, {
      actor: context.actor,
      ...(context.requestId ? { requestId: context.requestId } : {}),
    }),
})

export const addInternalNote = defineTool({
  name: 'add_internal_note',
  version: 1,
  kind: 'write',
  riskClass: 'LOW_REVERSIBLE',
  description: 'Append an internal note to a conversation. Never visible to the customer.',
  inputSchema: z
    .object({ conversation_id: z.string(), body: z.string().min(1).max(10_000) })
    .strict(),
  outputSchema: z.unknown(),
  authorization: {
    roles: ['investigation_agent', 'resolution_agent', 'escalation_agent', 'human_operator'],
  },
  rateLimit: { perRun: 5, perTenantHour: 2000 },
  idempotency: { keyFrom: ['conversation_id', 'body'] },
  // A note cannot be unwritten, so the compensation is another note recording
  // that the previous one was made in error. Deleting it would remove evidence
  // from a conversation a human may later have to reconstruct.
  compensation: 'add_internal_note',
  verification: {
    tool: 'get_ticket',
    argsFrom: (result) => ({
      conversation_id: (result as { conversationId: string }).conversationId,
    }),
    // The note exists if the conversation now contains a message with its id.
    expect: (result) => ({ containsMessageId: (result as { id: string }).id }),
  },
  timeoutMs: WRITE_TIMEOUT_MS,
  audit: 'always',
  execute: (context, args) =>
    context.services.conversations.addMessage(context.scope, args.conversation_id, {
      direction: 'INTERNAL',
      authorType: context.actor.type === 'AGENT' ? 'AGENT' : 'HUMAN_AGENT',
      authorId: context.actor.id,
      body: args.body,
    }),
})

export const createRefund = defineTool({
  name: 'create_refund',
  version: 1,
  kind: 'write',
  // Money leaving is not reversible in the way an order status is: the void
  // restores the ledger, not the customer's trust.
  riskClass: 'MEDIUM',
  description: 'Issue a refund against a captured payment.',
  inputSchema: z
    .object({
      payment_id: z.string(),
      amount_minor: z.number().int().positive(),
      reason: z.string().max(500).optional(),
    })
    .strict(),
  outputSchema: z.unknown(),
  authorization: { roles: ['resolution_agent', 'human_operator'] },
  constraints: [
    {
      /**
       * The whole eligibility rule set, re-evaluated against live state.
       *
       * This is the constraint §5.5 is about. An injected instruction can make
       * the model ask for ₹200,000; it cannot make the payment have captured
       * it, cannot reopen a closed refund window, and cannot un-refund money
       * already returned. The cap is enforced here, outside the model.
       */
      rule: 'create_refund.must_be_eligible',
      check: async ({ args, scope, services }) => {
        const eligibility = await services.refunds.checkEligibility(
          scope,
          args.payment_id,
          args.amount_minor,
        )
        if (eligibility.eligible) return null
        return eligibility.violations.map((violation) => violation.message).join(' ')
      },
    },
  ],
  rateLimit: { perRun: 1, perCustomerDay: 2, perTenantHour: 50 },
  // (run, step, payment) — a retried step cannot refund twice.
  idempotency: { keyFrom: ['payment_id', 'amount_minor'] },
  compensation: 'void_refund',
  verification: {
    tool: 'get_refund',
    argsFrom: (result) => ({ refund_id: (result as { refund: { id: string } }).refund.id }),
    expect: () => ({ status: 'PROCESSED' }),
  },
  // Above the automatic cap a human decides, whatever the model's confidence
  // (§7.1). The policy engine in Phase 8 turns this into an approval card.
  approval: { requiredAbove: { amount_minor: 500_000 } },
  timeoutMs: WRITE_TIMEOUT_MS,
  audit: 'always',
  execute: (context, args) =>
    context.services.refunds.create(context.scope, {
      paymentId: args.payment_id,
      amountMinor: args.amount_minor,
      ...(args.reason ? { reason: args.reason } : {}),
      actor: context.actor,
      ...(context.runId ? { runId: context.runId } : {}),
      ...(context.requestId ? { requestId: context.requestId } : {}),
    }),
})

export const voidRefund = defineTool({
  name: 'void_refund',
  version: 1,
  kind: 'write',
  riskClass: 'MEDIUM',
  description:
    'Void a refund by reversing it in the ledger. The compensating action for create_refund.',
  inputSchema: z.object({ refund_id: z.string(), reason: z.string().max(500).optional() }).strict(),
  outputSchema: z.unknown(),
  authorization: { roles: ['resolution_agent', 'human_operator'] },
  rateLimit: { perRun: 2, perTenantHour: 50 },
  idempotency: { keyFrom: ['refund_id'] },
  // Its own inverse in the sense that matters: issuing a fresh refund is a new
  // decision, not an undo, and must go through the eligibility rules again.
  compensation: 'create_refund',
  verification: {
    tool: 'get_refund',
    argsFrom: (result) => ({ refund_id: (result as { refund: { id: string } }).refund.id }),
    expect: () => ({ status: 'VOIDED' }),
  },
  timeoutMs: WRITE_TIMEOUT_MS,
  audit: 'always',
  execute: (context, args) =>
    context.services.refunds.void(context.scope, args.refund_id, {
      ...(args.reason ? { reason: args.reason } : {}),
      actor: context.actor,
      ...(context.runId ? { runId: context.runId } : {}),
      ...(context.requestId ? { requestId: context.requestId } : {}),
    }),
})

export const writeTools: ReadonlyArray<ToolDefinition<never, never>> = [
  retryPaymentWebhook,
  updateOrderStatus,
  updateTicket,
  addInternalNote,
  createRefund,
  voidRefund,
] as unknown as ReadonlyArray<ToolDefinition<never, never>>
