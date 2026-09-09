/**
 * Refund eligibility.
 *
 * The most consequential rule set in the system: it is the boundary between an
 * autonomous resolution and a customer who was refunded twice.
 *
 * Two design choices that matter more than the rules themselves:
 *
 * **Every violation is returned, not the first.** A caller that stops at the
 * first failure produces "window expired", the agent proposes a workaround, and
 * the second reason ("already fully refunded") only surfaces on the next
 * attempt. The approval card (§9.4) and the escalation packaging (§4.2) both
 * need the complete picture in one pass.
 *
 * **Eligibility and authority are separate.** This module answers "is this
 * refund permissible at all". It does NOT answer "may this actor perform it" —
 * that is the policy engine and the approval cap in Phase 8. Conflating them is
 * how a cap ends up enforced in a place a prompt can reach.
 */

export interface RefundPolicy {
  /** Days after delivery (or placement, if undelivered) that a refund is allowed. */
  windowDays: number
  /** At or below this, a refund needs no human approval (§7.1). */
  maxAutoRefundMinor: number
  /** Digital goods are non-refundable once downloaded (§4.2 policy_constraints). */
  prohibitDigitalGoods: boolean
}

/**
 * Fallback only. From Phase 7 these values are extracted from policy documents
 * at ingestion time and carried as structured constraints, effective-dated —
 * because a refund must be judged against the policy in force on the order
 * date, not today's (§6).
 */
export const DEFAULT_REFUND_POLICY: RefundPolicy = {
  windowDays: 30,
  maxAutoRefundMinor: 500_000, // ₹5,000
  prohibitDigitalGoods: true,
}

export interface RefundEligibilityInput {
  order: {
    status: string
    placedAt: Date
    deliveredAt: Date | null
    digitalGoods: boolean
    amountMinor: number
    currency: string
  }
  payment: {
    status: string
    capturedMinor: number
    currency: string
  }
  /** Sum of refunds already PROCESSED or in flight against this payment. */
  alreadyRefundedMinor: number
  requestedMinor: number
  now: Date
  policy?: RefundPolicy
}

export interface RefundViolation {
  rule: string
  message: string
}

export interface RefundEligibility {
  eligible: boolean
  violations: RefundViolation[]
  /** The largest refund that would be permitted right now. */
  maxRefundableMinor: number
  /**
   * True when the refund is permissible but exceeds the automatic cap. This is
   * NOT a rejection — it routes to the approval inbox (§9.4).
   */
  requiresApproval: boolean
  /** Days remaining in the window; negative once it has closed. */
  windowDaysRemaining: number
}

const MS_PER_DAY = 24 * 60 * 60 * 1000

export function evaluateRefundEligibility(input: RefundEligibilityInput): RefundEligibility {
  const policy = input.policy ?? DEFAULT_REFUND_POLICY
  const violations: RefundViolation[] = []

  const maxRefundableMinor = Math.max(0, input.payment.capturedMinor - input.alreadyRefundedMinor)

  // The window runs from delivery where there was one, and from placement
  // otherwise — a customer whose order never arrived should not lose their
  // window waiting for it.
  const windowStart = input.order.deliveredAt ?? input.order.placedAt
  const daysElapsed = (input.now.getTime() - windowStart.getTime()) / MS_PER_DAY
  const windowDaysRemaining = Math.floor(policy.windowDays - daysElapsed)

  if (input.payment.capturedMinor <= 0) {
    violations.push({
      rule: 'refund.no_captured_payment',
      message: 'No captured payment to refund against.',
    })
  }

  if (input.payment.status === 'FAILED') {
    violations.push({
      rule: 'refund.payment_failed',
      message: 'Payment failed; there is nothing to return.',
    })
  }

  if (windowDaysRemaining < 0) {
    violations.push({
      rule: 'refund.window_expired',
      message: `Refund window of ${policy.windowDays} days closed ${Math.abs(windowDaysRemaining)} days ago.`,
    })
  }

  if (policy.prohibitDigitalGoods && input.order.digitalGoods) {
    violations.push({
      rule: 'refund.digital_goods_prohibited',
      message: 'Digital goods are not refundable once delivered.',
    })
  }

  if (input.requestedMinor <= 0) {
    violations.push({
      rule: 'refund.non_positive_amount',
      message: 'Refund amount must be greater than zero.',
    })
  }

  // The double-refund guard. Everything else on this list is a policy question;
  // this one is money that does not exist.
  if (input.requestedMinor > maxRefundableMinor) {
    violations.push({
      rule: 'refund.exceeds_refundable_amount',
      message:
        maxRefundableMinor === 0
          ? 'This payment has already been fully refunded.'
          : `Requested ${input.requestedMinor} exceeds the ${maxRefundableMinor} minor units still refundable.`,
    })
  }

  if (input.order.currency !== input.payment.currency) {
    violations.push({
      rule: 'refund.currency_mismatch',
      message: `Order is in ${input.order.currency} but payment is in ${input.payment.currency}.`,
    })
  }

  return {
    eligible: violations.length === 0,
    violations,
    maxRefundableMinor,
    requiresApproval: input.requestedMinor > policy.maxAutoRefundMinor,
    windowDaysRemaining,
  }
}
