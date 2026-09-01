import { describe, expect, it } from 'vitest'
import { newPaymentId, newRunId } from '@axon/core'
import { moneySchema, paymentId, runId } from '../src/common/primitives.js'

describe('prefixed ids', () => {
  it('accepts the right prefix and rejects the wrong one', () => {
    expect(runId.safeParse(newRunId()).success).toBe(true)
    // The multi-tenant classic: a payment id passed where a run id belongs.
    expect(runId.safeParse(newPaymentId()).success).toBe(false)
    expect(paymentId.safeParse(newPaymentId()).success).toBe(true)
  })

  it('rejects malformed ids', () => {
    expect(runId.safeParse('run_not-a-ulid').success).toBe(false)
  })
})

describe('money', () => {
  it('rejects fractional minor units on the wire', () => {
    expect(moneySchema.safeParse({ amount: 10.5, currency: 'INR' }).success).toBe(false)
    expect(moneySchema.safeParse({ amount: 499900, currency: 'INR' }).success).toBe(true)
  })
})
