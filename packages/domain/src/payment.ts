/**
 * Payment lifecycle.
 *
 * `Payment.status` is a projection of the transaction ledger, and the machine
 * enforces that the projection cannot contradict the ledger: you cannot mark a
 * payment REFUNDED while transactions say only half the money went back.
 */
import { StateMachine, type TransitionMap } from '@axon/core'

export const PAYMENT_STATUSES = [
  'CREATED',
  'AUTHORIZED',
  'CAPTURED',
  'FAILED',
  'PARTIALLY_REFUNDED',
  'REFUNDED',
] as const

export type PaymentStatus = (typeof PAYMENT_STATUSES)[number]

const TRANSITIONS: TransitionMap<PaymentStatus> = {
  CREATED: ['AUTHORIZED', 'CAPTURED', 'FAILED'],
  AUTHORIZED: ['CAPTURED', 'FAILED'],
  // A capture is the point of no return: from here money only moves back out.
  CAPTURED: ['PARTIALLY_REFUNDED', 'REFUNDED'],
  PARTIALLY_REFUNDED: ['REFUNDED'],
  FAILED: [],
  REFUNDED: [],
}

export interface PaymentTransitionContext {
  capturedMinor: number
  refundedMinor: number
}

export const paymentStateMachine = new StateMachine<PaymentStatus, PaymentTransitionContext>({
  name: 'payment',
  transitions: TRANSITIONS,
  guards: [
    {
      to: 'REFUNDED',
      rule: 'payment.full_refund_requires_full_amount',
      check: (context) =>
        context.refundedMinor >= context.capturedMinor
          ? null
          : `Refunded ${context.refundedMinor} of ${context.capturedMinor} minor units; not fully refunded.`,
    },
    {
      to: 'PARTIALLY_REFUNDED',
      rule: 'payment.partial_refund_requires_partial_amount',
      check: (context) =>
        context.refundedMinor > 0 && context.refundedMinor < context.capturedMinor
          ? null
          : 'Partial refund requires a refunded amount above zero and below the captured amount.',
    },
  ],
})

/**
 * Derives status from the ledger rather than trusting a stored column.
 *
 * Used after every money movement, so the projection is recomputed from the
 * facts instead of being incremented — an increment that runs twice is a
 * corrupted status, and this cannot drift.
 */
export function derivePaymentStatus(input: {
  current: PaymentStatus
  capturedMinor: number
  refundedMinor: number
}): PaymentStatus {
  if (input.capturedMinor <= 0) return input.current
  if (input.refundedMinor <= 0) return 'CAPTURED'
  return input.refundedMinor >= input.capturedMinor ? 'REFUNDED' : 'PARTIALLY_REFUNDED'
}
