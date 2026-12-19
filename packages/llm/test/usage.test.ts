import { describe, expect, it } from 'vitest'
import { normalizeUsage } from '../src/usage.js'

describe('normalizeUsage', () => {
  it('reads the AI SDK v4 field names', () => {
    const { usage, complete } = normalizeUsage({ promptTokens: 10, completionTokens: 5 })
    expect(usage).toEqual({ inputTokens: 10, outputTokens: 5, totalTokens: 15 })
    expect(complete).toBe(true)
  })

  it('reads the v5 field names', () => {
    const { usage } = normalizeUsage({ inputTokens: 7, outputTokens: 3, totalTokens: 10 })
    expect(usage.totalTokens).toBe(10)
  })

  it('flags unreadable usage instead of silently billing zero', () => {
    const { usage, complete } = normalizeUsage(undefined)
    expect(usage.totalTokens).toBe(0)
    expect(complete).toBe(false)
  })
})
