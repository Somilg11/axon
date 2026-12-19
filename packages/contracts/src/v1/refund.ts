import { z } from 'zod'
import { isoDateTime, orderId, paymentId, workspaceId } from '../common/primitives.js'
import { timestamps } from './common.js'

export const refundStatus = z.enum(['REQUESTED', 'PROCESSING', 'PROCESSED', 'FAILED', 'VOIDED'])

export const refund = z
  .object({
    id: z.string(),
    workspaceId,
    orderId,
    paymentId,
    status: refundStatus,
    amountMinor: z.number().int(),
    currency: z.string(),
    reason: z.string().nullable(),
    processedAt: isoDateTime.nullable(),
  })
  .merge(timestamps)

export const refundViolation = z.object({
  rule: z.string().describe('Stable rule id, e.g. refund.window_expired'),
  message: z.string(),
})

/**
 * The full eligibility picture, returned whether or not a refund is possible.
 *
 * Deliberately shaped for the approval card (§9.4) and the escalation packaging
 * (§4.2): every violation at once, the maximum that *would* be allowed, and the
 * distinction between "not permitted" and "permitted but needs a human".
 */
export const refundEligibility = z.object({
  eligible: z.boolean(),
  violations: z.array(refundViolation),
  maxRefundableMinor: z.number().int(),
  requiresApproval: z
    .boolean()
    .describe('Permitted, but above the automatic cap — routes to approval, not rejection'),
  windowDaysRemaining: z.number().int(),
})

export const createRefund = z.object({
  paymentId,
  amountMinor: z.number().int().positive(),
  reason: z.string().max(500).optional(),
})

export const checkRefundEligibilityQuery = z.object({
  paymentId,
  amountMinor: z.coerce.number().int().positive(),
})

export const listRefundsQuery = z.object({
  status: refundStatus.optional(),
  orderId: orderId.optional(),
  paymentId: paymentId.optional(),
})

export type Refund = z.infer<typeof refund>
export type RefundEligibility = z.infer<typeof refundEligibility>
