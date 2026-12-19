/**
 * Opaque tokens: session identifiers and API keys.
 *
 * Both follow the same rule — the raw value is shown to the user exactly once,
 * and only a hash is stored. A database dump must not yield working
 * credentials, which is the entire difference between an embarrassing breach
 * and a catastrophic one.
 *
 * SHA-256 rather than Argon2 here, deliberately: these are 256-bit random
 * values, not human-chosen secrets, so there is no dictionary to defend
 * against, and a session lookup on every request cannot afford 19 MiB of
 * memory-hard hashing.
 */
import { createHash, randomBytes } from 'node:crypto'

const TOKEN_BYTES = 32

export interface GeneratedToken {
  /** Shown once, never stored. */
  plaintext: string
  /** What goes in the database. */
  hash: string
  /** First characters, stored plainly so a user can identify a key in a list. */
  prefix: string
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

export function generateSessionToken(): GeneratedToken {
  const plaintext = randomBytes(TOKEN_BYTES).toString('base64url')
  return { plaintext, hash: hashToken(plaintext), prefix: plaintext.slice(0, 8) }
}

export type ApiKeyEnvironment = 'live' | 'test'

/**
 * `ax_live_…` / `ax_test_…` (§8.6).
 *
 * The environment is in the token itself so a key pasted into the wrong
 * configuration is obvious on sight — and so secret scanners can recognise it.
 * A leaked key that nobody can identify is a leaked key nobody revokes.
 */
export function generateApiKey(environment: ApiKeyEnvironment): GeneratedToken {
  const random = randomBytes(TOKEN_BYTES).toString('base64url')
  const plaintext = `ax_${environment}_${random}`
  return {
    plaintext,
    hash: hashToken(plaintext),
    // Includes the environment marker, which is the part worth seeing in a list.
    prefix: plaintext.slice(0, 16),
  }
}

export function parseApiKeyEnvironment(key: string): ApiKeyEnvironment | null {
  if (key.startsWith('ax_live_')) return 'live'
  if (key.startsWith('ax_test_')) return 'test'
  return null
}

/** Last four, for display beside the prefix. */
export function tokenLast4(token: string): string {
  return token.slice(-4)
}
