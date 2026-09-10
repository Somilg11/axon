import { describe, expect, it } from 'vitest'
import {
  generateApiKey,
  generateSessionToken,
  hashToken,
  parseApiKeyEnvironment,
} from '../src/tokens.js'

describe('tokens', () => {
  it('never stores the raw session token', () => {
    const token = generateSessionToken()
    expect(token.hash).not.toBe(token.plaintext)
    expect(token.hash).toBe(hashToken(token.plaintext))
    expect(token.hash).toMatch(/^[0-9a-f]{64}$/)
  })

  it('marks API keys with their environment, so a misplaced key is obvious', () => {
    const live = generateApiKey('live')
    const test = generateApiKey('test')

    expect(live.plaintext.startsWith('ax_live_')).toBe(true)
    expect(test.plaintext.startsWith('ax_test_')).toBe(true)
    expect(parseApiKeyEnvironment(live.plaintext)).toBe('live')
    expect(parseApiKeyEnvironment(test.plaintext)).toBe('test')
    expect(parseApiKeyEnvironment('sk_live_something')).toBeNull()
  })

  it('keeps a searchable prefix that includes the environment', () => {
    const key = generateApiKey('live')
    expect(key.prefix).toBe(key.plaintext.slice(0, 16))
    expect(key.prefix).toContain('ax_live_')
  })

  it('generates unique values', () => {
    const values = new Set(Array.from({ length: 100 }, () => generateSessionToken().plaintext))
    expect(values.size).toBe(100)
  })
})
