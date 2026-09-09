/**
 * OpenAPI registration for the v1 surface.
 *
 * Kept beside the schemas rather than in one central file so a new resource is
 * a single module: schema, types, and its paths. The generated document is
 * committed and CI fails on drift, which is what stops the spec quietly
 * disagreeing with the runtime.
 */
import type { OpenAPIRegistry } from '@asteasolutions/zod-to-openapi'
import { z } from 'zod'
import {
  conversationId,
  cursorPaginationQuery,
  customerId,
  orderId,
  paginated,
  paymentId,
  problemDetails,
} from '../common/primitives.js'
import * as conversations from './conversation.js'
import * as customers from './customer.js'
import * as orders from './order.js'
import * as payments from './payment.js'
import * as refunds from './refund.js'

const WORKSPACE_HEADER = 'x-axon-workspace-id'

const json = <S extends z.ZodTypeAny>(schema: S) => ({ 'application/json': { schema } })
const problem = { 'application/problem+json': { schema: problemDetails } }

/** Attached to every route so the failure modes are documented, not implied. */
const commonErrors = {
  400: { description: 'Validation failed', content: problem },
  403: { description: 'Not permitted for this tenant', content: problem },
  404: { description: 'Not found', content: problem },
  422: {
    description: 'A domain invariant rejected the request; `rule` names which one',
    content: problem,
  },
}

const tenantHeader = z.object({
  [WORKSPACE_HEADER]: z
    .string()
    .describe(
      'Workspace scope. Phase 1 stand-in for authentication — not an authorization control.',
    ),
})

const idempotencyHeader = z.object({
  'idempotency-key': z
    .string()
    .min(8)
    .max(255)
    .describe('Required. Replaying a key returns the original response and performs no new work.'),
})

export function registerV1Paths(registry: OpenAPIRegistry): void {
  registry.register('Customer', customers.customer)
  registry.register('Order', orders.order)
  registry.register('OrderDetail', orders.orderDetail)
  registry.register('Payment', payments.payment)
  registry.register('PaymentDetail', payments.paymentDetail)
  registry.register('Refund', refunds.refund)
  registry.register('RefundEligibility', refunds.refundEligibility)
  registry.register('Conversation', conversations.conversation)
  registry.register('ConversationDetail', conversations.conversationDetail)
  registry.register('RetryWebhookResult', payments.retryWebhookResult)

  // ── Customers ───────────────────────────────────────────────────────────
  registry.registerPath({
    method: 'get',
    path: '/customers',
    tags: ['Customers'],
    summary: 'List customers',
    request: {
      headers: tenantHeader,
      query: customers.listCustomersQuery.merge(cursorPaginationQuery),
    },
    responses: {
      200: { description: 'A page of customers', content: json(paginated(customers.customer)) },
      ...commonErrors,
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/customers/{id}',
    tags: ['Customers'],
    summary: 'Get a customer',
    request: { headers: tenantHeader, params: z.object({ id: customerId }) },
    responses: {
      200: { description: 'The customer', content: json(customers.customer) },
      ...commonErrors,
    },
  })

  registry.registerPath({
    method: 'post',
    path: '/customers',
    tags: ['Customers'],
    summary: 'Create a customer',
    request: {
      headers: tenantHeader.merge(idempotencyHeader),
      body: { content: json(customers.createCustomer) },
    },
    responses: {
      201: { description: 'Created', content: json(customers.customer) },
      409: { description: 'Idempotency key reused with a different body', content: problem },
      ...commonErrors,
    },
  })

  // ── Orders ──────────────────────────────────────────────────────────────
  registry.registerPath({
    method: 'get',
    path: '/orders',
    tags: ['Orders'],
    summary: 'List orders',
    request: { headers: tenantHeader, query: orders.listOrdersQuery.merge(cursorPaginationQuery) },
    responses: {
      200: { description: 'A page of orders', content: json(paginated(orders.order)) },
      ...commonErrors,
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/orders/{id}',
    tags: ['Orders'],
    summary: 'Get an order with money and fulfilment aggregates',
    description:
      'Returns captured and refunded totals alongside the order. This is what makes a stranded order diagnosable in one request: `status` may read PAYMENT_FAILED while `capturedMinor` proves the money arrived.',
    request: { headers: tenantHeader, params: z.object({ id: orderId }) },
    responses: {
      200: { description: 'The order', content: json(orders.orderDetail) },
      ...commonErrors,
    },
  })

  registry.registerPath({
    method: 'patch',
    path: '/orders/{id}/status',
    tags: ['Orders'],
    summary: 'Move an order through its state machine',
    description:
      'Illegal transitions return 422 with the stable `rule` id that rejected them. The legal set for the current state is on `GET /orders/{id}` as `allowedTransitions`.',
    request: {
      headers: tenantHeader,
      params: z.object({ id: orderId }),
      body: { content: json(orders.updateOrderStatus) },
    },
    responses: {
      200: { description: 'The updated order', content: json(orders.order) },
      ...commonErrors,
    },
  })

  // ── Payments ────────────────────────────────────────────────────────────
  registry.registerPath({
    method: 'get',
    path: '/payments',
    tags: ['Payments'],
    summary: 'List payments',
    request: {
      headers: tenantHeader,
      query: payments.listPaymentsQuery.merge(cursorPaginationQuery),
    },
    responses: {
      200: { description: 'A page of payments', content: json(paginated(payments.payment)) },
      ...commonErrors,
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/payments/{id}',
    tags: ['Payments'],
    summary: 'Get a payment with its transaction ledger',
    request: { headers: tenantHeader, params: z.object({ id: paymentId }) },
    responses: {
      200: { description: 'The payment', content: json(payments.paymentDetail) },
      ...commonErrors,
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/payments/{id}/webhooks',
    tags: ['Payments'],
    summary: 'List webhook deliveries for a payment',
    request: { headers: tenantHeader, params: z.object({ id: paymentId }) },
    responses: {
      200: {
        description: 'Deliveries, newest first',
        content: json(z.array(payments.webhookDelivery)),
      },
      ...commonErrors,
    },
  })

  registry.registerPath({
    method: 'post',
    path: '/payments/{id}/retry-webhook',
    tags: ['Payments'],
    summary: 'Replay a failed provider webhook',
    description:
      'Re-drives the delivery and lets the order catch up. Returns the order status before and after so the caller can prove the world changed — the input to independent verification.',
    request: {
      headers: tenantHeader.merge(idempotencyHeader),
      params: z.object({ id: paymentId }),
    },
    responses: {
      200: { description: 'Replay outcome', content: json(payments.retryWebhookResult) },
      ...commonErrors,
    },
  })

  // ── Refunds ─────────────────────────────────────────────────────────────
  registry.registerPath({
    method: 'get',
    path: '/refunds/eligibility',
    tags: ['Refunds'],
    summary: 'Check whether a refund would be permitted',
    description:
      'Read-only. Returns every violation at once, the maximum currently refundable, and whether the amount is permitted but above the automatic cap — the last of which routes to approval rather than rejection.',
    request: { headers: tenantHeader, query: refunds.checkRefundEligibilityQuery },
    responses: {
      200: { description: 'Eligibility', content: json(refunds.refundEligibility) },
      ...commonErrors,
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/refunds',
    tags: ['Refunds'],
    summary: 'List refunds',
    request: {
      headers: tenantHeader,
      query: refunds.listRefundsQuery.merge(cursorPaginationQuery),
    },
    responses: {
      200: { description: 'A page of refunds', content: json(paginated(refunds.refund)) },
      ...commonErrors,
    },
  })

  registry.registerPath({
    method: 'post',
    path: '/refunds',
    tags: ['Refunds'],
    summary: 'Issue a refund',
    request: {
      headers: tenantHeader.merge(idempotencyHeader),
      body: { content: json(refunds.createRefund) },
    },
    responses: {
      201: { description: 'The refund', content: json(refunds.refund) },
      409: { description: 'Idempotency key reused with a different body', content: problem },
      ...commonErrors,
    },
  })

  // ── Conversations ───────────────────────────────────────────────────────
  registry.registerPath({
    method: 'get',
    path: '/conversations',
    tags: ['Conversations'],
    summary: 'List conversations',
    request: {
      headers: tenantHeader,
      query: conversations.listConversationsQuery.merge(cursorPaginationQuery),
    },
    responses: {
      200: {
        description: 'A page of conversations',
        content: json(paginated(conversations.conversation)),
      },
      ...commonErrors,
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/conversations/{id}',
    tags: ['Conversations'],
    summary: 'Get a conversation with its messages',
    request: { headers: tenantHeader, params: z.object({ id: conversationId }) },
    responses: {
      200: { description: 'The conversation', content: json(conversations.conversationDetail) },
      ...commonErrors,
    },
  })

  registry.registerPath({
    method: 'post',
    path: '/conversations',
    tags: ['Conversations'],
    summary: 'Open a conversation',
    request: {
      headers: tenantHeader.merge(idempotencyHeader),
      body: { content: json(conversations.createConversation) },
    },
    responses: {
      201: { description: 'Created', content: json(conversations.conversation) },
      ...commonErrors,
    },
  })

  registry.registerPath({
    method: 'post',
    path: '/conversations/{id}/messages',
    tags: ['Conversations'],
    summary: 'Append a message',
    description:
      'An inbound message on a RESOLVED conversation reopens it, so reopen rate stays measurable.',
    request: {
      headers: tenantHeader,
      params: z.object({ id: conversationId }),
      body: { content: json(conversations.createMessage) },
    },
    responses: {
      201: { description: 'The message', content: json(conversations.message) },
      ...commonErrors,
    },
  })

  registry.registerPath({
    method: 'patch',
    path: '/conversations/{id}/status',
    tags: ['Conversations'],
    summary: 'Move a conversation through its state machine',
    request: {
      headers: tenantHeader,
      params: z.object({ id: conversationId }),
      body: { content: json(conversations.updateConversationStatus) },
    },
    responses: {
      200: { description: 'The updated conversation', content: json(conversations.conversation) },
      ...commonErrors,
    },
  })
}
