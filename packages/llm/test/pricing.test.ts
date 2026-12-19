import { describe, expect, it } from 'vitest'
import { RATE_CARD_VERSION, isPriced, priceCall } from '../src/pricing.js'

describe('pricing', () => {
  it('prices a known model against a named rate card version', () => {
    const result = priceCall('claude-haiku-4-5-20251001', 1_000_000, 1_000_000)
    expect(result.usd).toBeCloseTo(6, 5) // $1 in + $5 out
    expect(result.credits).toBeCloseTo(600, 3)
    expect(result.rateCardVersion).toBe(RATE_CARD_VERSION)
    expect(result.priceKnown).toBe(true)
  })

  it('prices an unknown model pessimistically, never as free', () => {
    const result = priceCall('some-new-model', 1_000_000, 0)
    expect(result.priceKnown).toBe(false)
    expect(result.credits).toBeGreaterThan(0)
  })

  it('reflects the cost shape the routing table depends on', () => {
    const cheap = priceCall('claude-haiku-4-5-20251001', 10_000, 2_000).usd
    const expensive = priceCall('claude-opus-5', 10_000, 2_000).usd
    expect(expensive).toBeGreaterThan(cheap * 10)
    expect(isPriced('claude-opus-5')).toBe(true)
  })
})
