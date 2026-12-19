import { describe, expect, it } from 'vitest'
import { TOTP, Secret } from 'otpauth'
import { generateRecoveryCodes, generateTotpSecret, verifyTotp } from '../src/totp.js'

function codeFor(secret: string, at: number): string {
  return new TOTP({ secret: Secret.fromBase32(secret), digits: 6, period: 30 }).generate({
    timestamp: at,
  })
}

describe('TOTP', () => {
  const { secret, uri } = generateTotpSecret('agent@example.com')

  it('produces an enrolment URI an authenticator app understands', () => {
    expect(uri.startsWith('otpauth://totp/')).toBe(true)
    expect(uri).toContain('issuer=AXON')
  })

  it('accepts a current code', () => {
    const now = Date.now()
    expect(verifyTotp(secret, codeFor(secret, now), { now }).valid).toBe(true)
  })

  it('accepts one step of clock skew either side', () => {
    const now = Date.now()
    expect(verifyTotp(secret, codeFor(secret, now - 30_000), { now }).valid).toBe(true)
    expect(verifyTotp(secret, codeFor(secret, now + 30_000), { now }).valid).toBe(true)
  })

  it('rejects a code from further away', () => {
    // Every extra step of tolerance widens the replay window handed to whoever
    // watched the code being typed.
    const now = Date.now()
    expect(verifyTotp(secret, codeFor(secret, now - 120_000), { now }).valid).toBe(false)
  })

  it('rejects replay of an already-used counter', () => {
    // TOTP alone does not prevent replay within a step; the caller must record
    // the counter and refuse it a second time.
    const now = Date.now()
    const first = verifyTotp(secret, codeFor(secret, now), { now })
    expect(first.valid).toBe(true)

    const replay = verifyTotp(secret, codeFor(secret, now), {
      now,
      lastUsedCounter: first.counter,
    })
    expect(replay.valid).toBe(false)
  })

  it('rejects malformed input without throwing', () => {
    expect(verifyTotp(secret, 'abcdef').valid).toBe(false)
    expect(verifyTotp(secret, '12345').valid).toBe(false)
    expect(verifyTotp(secret, '').valid).toBe(false)
  })

  it('tolerates spaces, which is how people paste codes', () => {
    const now = Date.now()
    const code = codeFor(secret, now)
    expect(verifyTotp(secret, `${code.slice(0, 3)} ${code.slice(3)}`, { now }).valid).toBe(true)
  })
})

describe('recovery codes', () => {
  it('generates distinct codes without look-alike characters', () => {
    const codes = generateRecoveryCodes(10)
    expect(codes).toHaveLength(10)
    expect(new Set(codes).size).toBe(10)
    // No 0/O or 1/I/L — these get read aloud and typed from paper.
    for (const code of codes)
      expect(code).toMatch(
        /^[ABCDEFGHJKMNPQRSTVWXYZ23456789]{5}-[ABCDEFGHJKMNPQRSTVWXYZ23456789]{5}$/,
      )
  })
})
