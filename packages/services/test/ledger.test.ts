import { describe, expect, it } from 'vitest'
import { computeLedgerTotals } from '../src/ledger.js'

/**
 * The ledger arithmetic, asserted directly.
 *
 * Three services need to answer "how much moved". When each computed it
 * separately they disagreed the moment a refund was voided — one read it as
 * still refunded, another as restored. A customer statement that cannot be
 * explained is worse than the original mistake, so the rules live in one place
 * and are pinned here.
 */
describe('computeLedgerTotals', () => {
  it('reads a plain capture', () => {
    expect(computeLedgerTotals({ CAPTURE: 499900 })).toEqual({
      capturedMinor: 499900,
      refundedMinor: 0,
    })
  })

  it('treats refunds as positive magnitude despite being stored negative', () => {
    // Signed storage lets the column sum to a net position; callers want a
    // magnitude.
    expect(computeLedgerTotals({ CAPTURE: 499900, REFUND: -200000 })).toEqual({
      capturedMinor: 499900,
      refundedMinor: 200000,
    })
  })

  it('counts a chargeback alongside refunds', () => {
    expect(
      computeLedgerTotals({ CAPTURE: 499900, REFUND: -100000, CHARGEBACK: -50000 }),
    ).toMatchObject({ refundedMinor: 150000 })
  })

  it('restores the balance when a refund is voided', () => {
    // The compensation path: void_refund writes a positive ADJUSTMENT rather
    // than deleting the refund row, so the history still explains itself.
    expect(computeLedgerTotals({ CAPTURE: 499900, REFUND: -200000, ADJUSTMENT: 200000 })).toEqual({
      capturedMinor: 499900,
      refundedMinor: 0,
    })
  })

  it('handles a partial void', () => {
    expect(
      computeLedgerTotals({ CAPTURE: 499900, REFUND: -200000, ADJUSTMENT: 50000 }),
    ).toMatchObject({ refundedMinor: 150000 })
  })

  it('never reports a negative refund', () => {
    // An over-adjustment is a data problem; reporting it as negative would
    // propagate into eligibility arithmetic and permit a refund larger than the
    // capture.
    expect(
      computeLedgerTotals({ CAPTURE: 499900, REFUND: -100000, ADJUSTMENT: 500000 }),
    ).toMatchObject({ refundedMinor: 0 })
  })

  it('reads an empty ledger as nothing captured', () => {
    expect(computeLedgerTotals({})).toEqual({ capturedMinor: 0, refundedMinor: 0 })
  })
})
