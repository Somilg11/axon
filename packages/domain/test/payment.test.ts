import { describe, expect, it } from 'vitest'
import {
  PAYMENT_STATUSES,
  derivePaymentStatus,
  paymentStateMachine,
  type PaymentStatus,
} from '../src/payment.js'

describe('payment state machine', () => {
  it('rejects every transition not in the graph', () => {
    const context = { capturedMinor: 100, refundedMinor: 0 }
    for (const from of PAYMENT_STATUSES) {
      for (const to of PAYMENT_STATUSES) {
        if (from === to || paymentStateMachine.canTransition(from, to)) continue
        expect(() => paymentStateMachine.assert(from, to, context)).toThrow()
      }
    }
  })

  it('never allows a captured payment back to an earlier state', () => {
    const earlier: PaymentStatus[] = ['CREATED', 'AUTHORIZED', 'FAILED']
    for (const to of earlier) {
      expect(paymentStateMachine.canTransition('CAPTURED', to)).toBe(false)
    }
  })

  it('will not mark a payment REFUNDED while money is outstanding', () => {
    const result = paymentStateMachine.evaluate('CAPTURED', 'REFUNDED', {
      capturedMinor: 499900,
      refundedMinor: 250000,
    })
    expect(result.allowed).toBe(false)
    expect(result.rule).toBe('payment.full_refund_requires_full_amount')
  })
})

describe('derivePaymentStatus', () => {
  // Derived from the ledger, never incremented — an increment that runs twice
  // corrupts the status, and this cannot drift.
  it.each([
    { captured: 0, refunded: 0, current: 'CREATED' as const, expected: 'CREATED' },
    { captured: 100, refunded: 0, current: 'CAPTURED' as const, expected: 'CAPTURED' },
    { captured: 100, refunded: 40, current: 'CAPTURED' as const, expected: 'PARTIALLY_REFUNDED' },
    { captured: 100, refunded: 100, current: 'CAPTURED' as const, expected: 'REFUNDED' },
    // Over-refund (a chargeback on top of a refund) still reads as REFUNDED
    // rather than falling through to a nonsense state.
    { captured: 100, refunded: 150, current: 'CAPTURED' as const, expected: 'REFUNDED' },
  ])(
    'captured $captured refunded $refunded → $expected',
    ({ captured, refunded, current, expected }) => {
      expect(
        derivePaymentStatus({ current, capturedMinor: captured, refundedMinor: refunded }),
      ).toBe(expected)
    },
  )
})
