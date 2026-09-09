import { z } from 'zod'
import { isoDateTime, orderId, paymentId, workspaceId } from '../common/primitives.js'
import { timestamps } from './common.js'

export const paymentStatus = z.enum([
  'CREATED',
  'AUTHORIZED',
  'CAPTURED',
  'FAILED',
  'PARTIALLY_REFUNDED',
  'REFUNDED',
])

export const transactionType = z.enum([
  'AUTHORIZE',
  'CAPTURE',
  'REFUND',
  'CHARGEBACK',
  'ADJUSTMENT',
])

export const transaction = z.object({
  id: z.string(),
  type: transactionType,
  /** Signed: captures positive, refunds and chargebacks negative. */
  amountMinor: z.number().int(),
  currency: z.string(),
  externalRef: z.string().nullable(),
  occurredAt: isoDateTime,
})

export const payment = z
  .object({
    id: paymentId,
    workspaceId,
    orderId,
    externalRef: z.string(),
    status: paymentStatus,
    amountMinor: z.number().int(),
    currency: z.string(),
    method: z.string().nullable(),
    /** Last four only. Card data never enters a prompt or a log (§13.1). */
    cardLast4: z.string().nullable(),
    capturedAt: isoDateTime.nullable(),
    failureReason: z.string().nullable(),
  })
  .merge(timestamps)

export const paymentDetail = payment.extend({
  capturedMinor: z.number().int(),
  refundedMinor: z.number().int(),
  transactions: z.array(transaction),
})

export const webhookDeliveryStatus = z.enum(['PENDING', 'DELIVERED', 'FAILED', 'ABANDONED'])

export const webhookDelivery = z.object({
  id: z.string(),
  paymentId,
  event: z.string(),
  status: webhookDeliveryStatus,
  attempts: z.number().int(),
  lastError: z.string().nullable(),
  lastAttemptAt: isoDateTime.nullable(),
  deliveredAt: isoDateTime.nullable(),
})

/**
 * Result of re-driving a failed webhook.
 *
 * `orderStatusBefore`/`After` are the point: they are the evidence that the
 * world actually changed, which is what the verification step (§4.2) compares
 * against `expected_state_after`. An endpoint that returned only `{ok: true}`
 * would make verification impossible.
 */
export const retryWebhookResult = z.object({
  delivered: z.boolean(),
  attempts: z.number().int(),
  webhook: webhookDelivery,
  orderStatusBefore: z.string(),
  orderStatusAfter: z.string(),
  orderChanged: z.boolean(),
})

export const listPaymentsQuery = z.object({
  status: paymentStatus.optional(),
  orderId: orderId.optional(),
  externalRef: z.string().optional(),
})

export type Payment = z.infer<typeof payment>
export type PaymentDetail = z.infer<typeof paymentDetail>
export type RetryWebhookResult = z.infer<typeof retryWebhookResult>
