/**
 * Order lifecycle.
 *
 * The transition graph is the product rule, written once. Both the HTTP API and
 * (from Phase 3) the `update_order_status` MCP tool assert against this, which
 * is what makes "allowed transitions only" in the tool registry true rather
 * than aspirational.
 */
import { StateMachine, type TransitionMap } from '@axon/core'

export const ORDER_STATUSES = [
  'CREATED',
  'PAYMENT_PENDING',
  'PAYMENT_FAILED',
  'CONFIRMED',
  'PACKED',
  'SHIPPED',
  'DELIVERED',
  'CANCELLED',
  'REFUNDED',
] as const

export type OrderStatus = (typeof ORDER_STATUSES)[number]

/**
 * Two edges here are worth reading twice.
 *
 * `PAYMENT_FAILED → CONFIRMED` is the recovery path for the reference scenario
 * (§23.1): the payment captured, the webhook died, the order was left behind.
 * Without this edge the only remedies are a refund or a human, which is exactly
 * the outcome AXON exists to avoid. It is guarded — see below.
 *
 * `SHIPPED` and `DELIVERED` have no edge to `CANCELLED`. Goods in a van cannot
 * be un-sent; that path is a return, which resolves to `REFUNDED`.
 */
const TRANSITIONS: TransitionMap<OrderStatus> = {
  CREATED: ['PAYMENT_PENDING', 'CANCELLED'],
  PAYMENT_PENDING: ['CONFIRMED', 'PAYMENT_FAILED', 'CANCELLED'],
  PAYMENT_FAILED: ['PAYMENT_PENDING', 'CONFIRMED', 'CANCELLED'],
  CONFIRMED: ['PACKED', 'CANCELLED', 'REFUNDED'],
  PACKED: ['SHIPPED', 'CANCELLED', 'REFUNDED'],
  SHIPPED: ['DELIVERED', 'REFUNDED'],
  DELIVERED: ['REFUNDED'],
  CANCELLED: ['REFUNDED'],
  REFUNDED: [],
}

export interface OrderTransitionContext {
  /** Total captured across every payment on the order, in minor units. */
  capturedMinor: number
  /** Total refunded so far, in minor units. */
  refundedMinor: number
  orderAmountMinor: number
  hasPendingShipment: boolean
}

export const orderStateMachine = new StateMachine<OrderStatus, OrderTransitionContext>({
  name: 'order',
  transitions: TRANSITIONS,
  guards: [
    {
      // The invariant that makes webhook recovery safe. An agent (or a human)
      // may only move a failed order to CONFIRMED if the money is genuinely
      // captured. Without this, "retry the webhook" becomes "confirm orders
      // that were never paid for" the first time someone calls it optimistically.
      from: 'PAYMENT_FAILED',
      to: 'CONFIRMED',
      rule: 'order.confirm_requires_capture',
      check: (context) =>
        context.capturedMinor >= context.orderAmountMinor
          ? null
          : `Cannot confirm: captured ${context.capturedMinor} of ${context.orderAmountMinor} minor units.`,
    },
    {
      to: 'REFUNDED',
      rule: 'order.refunded_requires_full_refund',
      check: (context) =>
        context.refundedMinor >= context.capturedMinor && context.capturedMinor > 0
          ? null
          : `Cannot mark refunded: ${context.refundedMinor} of ${context.capturedMinor} minor units refunded.`,
    },
    {
      to: 'CANCELLED',
      rule: 'order.cancel_blocked_by_shipment',
      check: (context) =>
        context.hasPendingShipment ? 'Cannot cancel: a shipment is already in transit.' : null,
    },
  ],
})

/** Orders in these states have money that may still need returning. */
export const REFUNDABLE_ORDER_STATUSES: readonly OrderStatus[] = [
  'CONFIRMED',
  'PACKED',
  'SHIPPED',
  'DELIVERED',
  'CANCELLED',
]

export function isOrderRefundable(status: OrderStatus): boolean {
  return REFUNDABLE_ORDER_STATUSES.includes(status)
}
