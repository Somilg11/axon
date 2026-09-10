/**
 * TOTP, mandatory for privileged roles (docs/axon.md §8.6).
 *
 * Two properties that are easy to get wrong and expensive to get wrong:
 *
 * **A ±1 step window, not more.** Each additional step of tolerance widens the
 * window an intercepted code stays valid in. One step either side covers clock
 * skew; three steps is a 90-second replay window handed to an attacker.
 *
 * **Codes must be single-use.** TOTP alone does not prevent replay within the
 * same step — the caller is responsible for rejecting a counter value it has
 * already accepted, which `lastUsedCounter` exists for.
 */
import { Secret, TOTP } from 'otpauth'

const PERIOD_SECONDS = 30
const DIGITS = 6
const ALGORITHM = 'SHA1' // What every authenticator app implements.
const WINDOW_STEPS = 1

export interface TotpSetup {
  /** Base32 secret, stored encrypted under the tenant's data key. */
  secret: string
  /** `otpauth://` URI for the QR code. Contains the secret — never log it. */
  uri: string
}

export function generateTotpSecret(accountLabel: string, issuer = 'AXON'): TotpSetup {
  const secret = new Secret({ size: 20 })
  const totp = new TOTP({
    issuer,
    label: accountLabel,
    algorithm: ALGORITHM,
    digits: DIGITS,
    period: PERIOD_SECONDS,
    secret,
  })
  return { secret: secret.base32, uri: totp.toString() }
}

export interface TotpVerification {
  valid: boolean
  /**
   * The time step the code matched. The caller MUST persist this and reject
   * any subsequent code at the same counter, or a code observed over the
   * shoulder stays usable for the rest of its window.
   */
  counter?: number
}

export function verifyTotp(
  secret: string,
  token: string,
  options: { lastUsedCounter?: number; now?: number } = {},
): TotpVerification {
  const normalized = token.replace(/\s/g, '')
  if (!/^\d{6}$/.test(normalized)) return { valid: false }

  const totp = new TOTP({
    algorithm: ALGORITHM,
    digits: DIGITS,
    period: PERIOD_SECONDS,
    secret: Secret.fromBase32(secret),
  })

  const timestamp = options.now ?? Date.now()
  const delta = totp.validate({ token: normalized, window: WINDOW_STEPS, timestamp })
  if (delta === null) return { valid: false }

  const counter = Math.floor(timestamp / 1000 / PERIOD_SECONDS) + delta

  // Replay within the same step, or a rewind to an older one.
  if (options.lastUsedCounter !== undefined && counter <= options.lastUsedCounter) {
    return { valid: false }
  }

  return { valid: true, counter }
}

/**
 * Recovery codes for a lost authenticator.
 *
 * Stored hashed like passwords — they ARE passwords, and a support engineer
 * reading them from the database is precisely the compromise they defend
 * against. Single-use; consumed codes are deleted, not flagged.
 */
export function generateRecoveryCodes(count = 10): string[] {
  const alphabet = 'ABCDEFGHJKMNPQRSTVWXYZ23456789' // No look-alike characters.
  const codes: string[] = []

  for (let index = 0; index < count; index++) {
    let code = ''
    const bytes = new Uint8Array(10)
    crypto.getRandomValues(bytes)
    for (const byte of bytes) code += alphabet[byte % alphabet.length]
    codes.push(`${code.slice(0, 5)}-${code.slice(5)}`)
  }

  return codes
}
