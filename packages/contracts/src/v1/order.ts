import { z } from 'zod'
import { customerId, isoDateTime, orderId, workspaceId } from '../common/primitives.js'
import { availableAction, timestamps } from './common.js'

export const orderStatus = z.enum([
  'CREATED',
  'PAYMENT_PENDING',
  'PAYMENT_FAILED',
  'CONFIRMED',
  'PACKED',
  'SHIPPED',
  'DELIVERED',
  'CANCELLED',
  'REFUNDED',
])

export const orderItem = z.object({
  sku: z.string(),
  qty: z.number().int().positive(),
  amountMinor: z.number().int().nonnegative(),
})

export const order = z
  .object({
    id: orderId,
    workspaceId,
    customerId,
    externalRef: z.string(),
    status: orderStatus,
    amountMinor: z.number().int(),
    currency: z.string(),
    digitalGoods: z.boolean(),
    items: z.array(orderItem),
    placedAt: isoDateTime,
    deliveredAt: isoDateTime.nullable(),
  })
  .merge(timestamps)

/**
 * The order plus everything needed to reason about it in one round trip.
 *
 * Built for the investigation agent (Phase 6) as much as for the UI: the
 * reference scenario turns on noticing that `capturedMinor` disagrees with
 * `status`, and that comparison is impossible if the caller has to make three
 * requests and correlate them.
 */
export const orderDetail = order.extend({
  capturedMinor: z.number().int().describe('Total captured across all payments'),
  refundedMinor: z.number().int().describe('Total refunded across all payments'),
  paymentCount: z.number().int(),
  hasInFlightShipment: z.boolean(),
  /** Legal next states given the live world — the caller need not know the graph. */
  allowedTransitions: z.array(orderStatus),
  actions: z.array(availableAction),
})

export const updateOrderStatus = z.object({
  status: orderStatus,
  reason: z.string().max(500).optional(),
})

export const listOrdersQuery = z.object({
  status: orderStatus.optional(),
  customerId: customerId.optional(),
  externalRef: z.string().optional(),
})

export type Order = z.infer<typeof order>
export type OrderDetail = z.infer<typeof orderDetail>
