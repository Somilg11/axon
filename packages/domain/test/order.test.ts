import { describe, expect, it } from 'vitest'
import { InvariantViolationError } from '@axon/core'
import { ORDER_STATUSES, orderStateMachine, type OrderStatus } from '../src/order.js'

const healthy = {
  capturedMinor: 499900,
  refundedMinor: 0,
  orderAmountMinor: 499900,
  hasPendingShipment: false,
}

describe('order state machine', () => {
  it('rejects every transition not in the graph', () => {
    // Exhaustive: the Phase 1 exit criterion is "every illegal order transition
    // rejected", so the test enumerates the full matrix rather than sampling.
    const illegal: Array<[OrderStatus, OrderStatus]> = []
    for (const from of ORDER_STATUSES) {
      for (const to of ORDER_STATUSES) {
        if (from === to) continue
        if (!orderStateMachine.canTransition(from, to)) illegal.push([from, to])
      }
    }

    expect(illegal.length).toBeGreaterThan(0)
    for (const [from, to] of illegal) {
      expect(() => orderStateMachine.assert(from, to, healthy)).toThrow(InvariantViolationError)
    }
  })

  it('treats a no-op transition as an error, not a success', () => {
    // Silently accepting CONFIRMED → CONFIRMED hides a double-execution bug in
    // the caller, which is the same bug that later double-refunds.
    expect(() => orderStateMachine.assert('CONFIRMED', 'CONFIRMED', healthy)).toThrow(
      /already CONFIRMED/,
    )
  })

  it('cannot cancel an order once goods are in transit', () => {
    expect(orderStateMachine.canTransition('SHIPPED', 'CANCELLED')).toBe(false)
    expect(orderStateMachine.canTransition('DELIVERED', 'CANCELLED')).toBe(false)
  })

  it('treats REFUNDED as terminal', () => {
    expect(orderStateMachine.isTerminal('REFUNDED')).toBe(true)
    for (const to of ORDER_STATUSES) {
      if (to === 'REFUNDED') continue
      expect(orderStateMachine.canTransition('REFUNDED', to)).toBe(false)
    }
  })

  describe('webhook recovery: PAYMENT_FAILED → CONFIRMED', () => {
    it('is allowed when the money is genuinely captured', () => {
      expect(() => orderStateMachine.assert('PAYMENT_FAILED', 'CONFIRMED', healthy)).not.toThrow()
    })

    it('is blocked when nothing was captured', () => {
      // Without this guard, "retry the webhook" becomes "confirm unpaid orders".
      expect(() =>
        orderStateMachine.assert('PAYMENT_FAILED', 'CONFIRMED', {
          ...healthy,
          capturedMinor: 0,
        }),
      ).toThrow(/captured 0 of 499900/)
    })

    it('is blocked on a partial capture', () => {
      const result = orderStateMachine.evaluate('PAYMENT_FAILED', 'CONFIRMED', {
        ...healthy,
        capturedMinor: 100000,
      })
      expect(result.allowed).toBe(false)
      expect(result.rule).toBe('order.confirm_requires_capture')
    })
  })

  describe('REFUNDED guard', () => {
    it('requires the full captured amount to have been returned', () => {
      const partial = orderStateMachine.evaluate('DELIVERED', 'REFUNDED', {
        ...healthy,
        refundedMinor: 100000,
      })
      expect(partial.allowed).toBe(false)
      expect(partial.rule).toBe('order.refunded_requires_full_refund')

      const full = orderStateMachine.evaluate('DELIVERED', 'REFUNDED', {
        ...healthy,
        refundedMinor: 499900,
      })
      expect(full.allowed).toBe(true)
    })
  })

  it('blocks cancellation while a shipment is in flight', () => {
    const result = orderStateMachine.evaluate('CONFIRMED', 'CANCELLED', {
      ...healthy,
      hasPendingShipment: true,
    })
    expect(result.allowed).toBe(false)
    expect(result.rule).toBe('order.cancel_blocked_by_shipment')
  })

  it('exposes the legal next states so callers need not duplicate the table', () => {
    expect(orderStateMachine.allowedFrom('PAYMENT_FAILED')).toEqual([
      'PAYMENT_PENDING',
      'CONFIRMED',
      'CANCELLED',
    ])
  })
})
