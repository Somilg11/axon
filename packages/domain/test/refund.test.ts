import { describe, expect, it } from 'vitest'
import {
  DEFAULT_REFUND_POLICY,
  evaluateRefundEligibility,
  type RefundEligibilityInput,
} from '../src/refund.js'

const NOW = new Date('2026-09-09T10:00:00Z')
const daysBefore = (days: number) => new Date(NOW.getTime() - days * 24 * 60 * 60 * 1000)

function input(overrides: Partial<RefundEligibilityInput> = {}): RefundEligibilityInput {
  return {
    order: {
      status: 'DELIVERED',
      placedAt: daysBefore(10),
      deliveredAt: daysBefore(5),
      digitalGoods: false,
      amountMinor: 499900,
      currency: 'INR',
    },
    payment: { status: 'CAPTURED', capturedMinor: 499900, currency: 'INR' },
    alreadyRefundedMinor: 0,
    requestedMinor: 250000,
    now: NOW,
    ...overrides,
  }
}

const rules = (result: { violations: Array<{ rule: string }> }) =>
  result.violations.map((v) => v.rule)

describe('refund eligibility', () => {
  it('permits a straightforward in-window refund', () => {
    const result = evaluateRefundEligibility(input())
    expect(result.eligible).toBe(true)
    expect(result.violations).toEqual([])
    expect(result.maxRefundableMinor).toBe(499900)
  })

  it('rejects once the window has closed, and says by how much', () => {
    const result = evaluateRefundEligibility(
      input({
        order: {
          ...input().order,
          placedAt: daysBefore(50),
          deliveredAt: daysBefore(45),
        },
      }),
    )
    expect(rules(result)).toContain('refund.window_expired')
    expect(result.violations[0]?.message).toMatch(/closed 15 days ago/)
    expect(result.windowDaysRemaining).toBe(-15)
  })

  it('runs the window from placement when the order never arrived', () => {
    // A customer waiting on an undelivered order must not lose their window
    // while waiting for it.
    const result = evaluateRefundEligibility(
      input({
        order: {
          ...input().order,
          status: 'SHIPPED',
          placedAt: daysBefore(20),
          deliveredAt: null,
        },
      }),
    )
    expect(result.eligible).toBe(true)
    expect(result.windowDaysRemaining).toBe(10)
  })

  it('blocks a double refund on an already fully-refunded payment', () => {
    const result = evaluateRefundEligibility(
      input({ alreadyRefundedMinor: 499900, requestedMinor: 100000 }),
    )
    expect(rules(result)).toContain('refund.exceeds_refundable_amount')
    expect(result.maxRefundableMinor).toBe(0)
    expect(result.violations.map((v) => v.message)).toContain(
      'This payment has already been fully refunded.',
    )
  })

  it('caps a second refund at what remains', () => {
    const result = evaluateRefundEligibility(
      input({ alreadyRefundedMinor: 400000, requestedMinor: 150000 }),
    )
    expect(result.maxRefundableMinor).toBe(99900)
    expect(rules(result)).toContain('refund.exceeds_refundable_amount')
  })

  it('prohibits refunds on digital goods', () => {
    const result = evaluateRefundEligibility(
      input({ order: { ...input().order, digitalGoods: true } }),
    )
    expect(rules(result)).toContain('refund.digital_goods_prohibited')
  })

  it('refuses to refund a payment that never captured', () => {
    const result = evaluateRefundEligibility(
      input({ payment: { status: 'FAILED', capturedMinor: 0, currency: 'INR' } }),
    )
    expect(rules(result)).toEqual(
      expect.arrayContaining([
        'refund.no_captured_payment',
        'refund.payment_failed',
        'refund.exceeds_refundable_amount',
      ]),
    )
  })

  it('reports EVERY violation in one pass, not just the first', () => {
    // The approval card and the escalation packaging both need the complete
    // picture; a first-failure short circuit produces a game of whack-a-mole.
    const result = evaluateRefundEligibility(
      input({
        order: {
          ...input().order,
          placedAt: daysBefore(60),
          deliveredAt: daysBefore(55),
          digitalGoods: true,
        },
        alreadyRefundedMinor: 499900,
      }),
    )
    expect(result.violations.length).toBeGreaterThanOrEqual(3)
    expect(rules(result)).toEqual(
      expect.arrayContaining([
        'refund.window_expired',
        'refund.digital_goods_prohibited',
        'refund.exceeds_refundable_amount',
      ]),
    )
  })

  it('separates "needs approval" from "not allowed"', () => {
    // ₹85,000 on a valid order is permissible — it just is not autonomous.
    // Conflating the two is how a legitimate refund gets refused outright.
    const result = evaluateRefundEligibility(
      input({
        order: { ...input().order, amountMinor: 8_500_000 },
        payment: { status: 'CAPTURED', capturedMinor: 8_500_000, currency: 'INR' },
        requestedMinor: 8_500_000,
      }),
    )
    expect(result.eligible).toBe(true)
    expect(result.requiresApproval).toBe(true)
  })

  it('treats the auto cap as inclusive', () => {
    const atCap = evaluateRefundEligibility(
      input({ requestedMinor: DEFAULT_REFUND_POLICY.maxAutoRefundMinor }),
    )
    expect(atCap.requiresApproval).toBe(false)

    const overCap = evaluateRefundEligibility(
      input({ requestedMinor: DEFAULT_REFUND_POLICY.maxAutoRefundMinor + 1 }),
    )
    expect(overCap.requiresApproval).toBe(true)
  })

  it('honours a policy override, since Phase 7 extracts these per tenant', () => {
    const result = evaluateRefundEligibility(
      input({
        order: { ...input().order, placedAt: daysBefore(50), deliveredAt: daysBefore(45) },
        policy: { windowDays: 60, maxAutoRefundMinor: 100000, prohibitDigitalGoods: false },
      }),
    )
    expect(result.eligible).toBe(true)
    expect(result.requiresApproval).toBe(true)
  })

  it('rejects a non-positive amount', () => {
    expect(rules(evaluateRefundEligibility(input({ requestedMinor: 0 })))).toContain(
      'refund.non_positive_amount',
    )
  })

  it('rejects a currency mismatch', () => {
    const result = evaluateRefundEligibility(
      input({ payment: { status: 'CAPTURED', capturedMinor: 499900, currency: 'USD' } }),
    )
    expect(rules(result)).toContain('refund.currency_mismatch')
  })
})
