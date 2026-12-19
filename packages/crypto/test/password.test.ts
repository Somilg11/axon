import { describe, expect, it } from 'vitest'
import {
  hashPassword,
  needsRehash,
  validatePasswordStrength,
  verifyPassword,
} from '../src/password.js'

describe('password hashing', () => {
  it('verifies a correct password and rejects a wrong one', async () => {
    const hash = await hashPassword('correct horse battery staple')
    expect(await verifyPassword(hash, 'correct horse battery staple')).toBe(true)
    expect(await verifyPassword(hash, 'wrong horse battery staple')).toBe(false)
  })

  it('uses Argon2id with the OWASP minimum parameters', async () => {
    const hash = await hashPassword('a password long enough')
    expect(hash.startsWith('$argon2id$')).toBe(true)
    expect(hash).toMatch(/m=19456/)
    expect(hash).toMatch(/t=2/)
  })

  it('salts, so identical passwords hash differently', async () => {
    const [first, second] = await Promise.all([
      hashPassword('identical password'),
      hashPassword('identical password'),
    ])
    expect(first).not.toBe(second)
  })

  it('treats a corrupt hash as a failed login, not an error', async () => {
    // Throwing here would be an oracle: it tells an attacker which accounts
    // have unusual stored values.
    expect(await verifyPassword('not-a-hash', 'anything')).toBe(false)
    expect(await verifyPassword('', 'anything')).toBe(false)
  })

  it('flags hashes made with weaker parameters for upgrade on next login', () => {
    expect(needsRehash('$argon2id$v=19$m=4096,t=1,p=1$abc$def')).toBe(true)
    expect(needsRehash('$argon2id$v=19$m=19456,t=2,p=1$abc$def')).toBe(false)
    expect(needsRehash('garbage')).toBe(true)
  })

  it('enforces length over composition rules', () => {
    expect(validatePasswordStrength('short')).toMatch(/at least 12/)
    expect(validatePasswordStrength('a'.repeat(12))).toBeNull()
    // An unbounded input against a memory-hard hash is a cheap denial of service.
    expect(validatePasswordStrength('a'.repeat(2000))).toMatch(/at most 1024/)
  })
})
