/**
 * Password hashing — Argon2id (docs/axon.md §8.6).
 *
 * Argon2id rather than bcrypt or scrypt because it is memory-hard in a way that
 * makes GPU and ASIC cracking expensive, and it is the current OWASP
 * recommendation. The parameters below follow OWASP's minimum for Argon2id:
 * 19 MiB, 2 iterations, parallelism 1.
 *
 * Every hash embeds its own parameters, so raising the cost later does not
 * invalidate existing hashes — `needsRehash` detects the stale ones and they
 * are upgraded on the next successful login.
 */
import { hash, verify } from '@node-rs/argon2'

// `Algorithm.Argon2id` is an ambient const enum, which `isolatedModules` cannot
// inline. The numeric value is stable and part of the library's public surface.
const ARGON2ID = 2

const PARAMS = {
  algorithm: ARGON2ID,
  memoryCost: 19_456, // KiB — OWASP minimum for Argon2id
  timeCost: 2,
  parallelism: 1,
} as const

export async function hashPassword(password: string): Promise<string> {
  return hash(password, PARAMS)
}

/**
 * Returns false rather than throwing on a malformed hash.
 *
 * A corrupted hash column must read as "wrong password", not as a 500 — an
 * error here is an oracle telling an attacker which accounts have unusual
 * stored values.
 */
export async function verifyPassword(hashValue: string, password: string): Promise<boolean> {
  try {
    return await verify(hashValue, password, PARAMS)
  } catch {
    return false
  }
}

/** True when a stored hash used weaker parameters than we now require. */
export function needsRehash(hashValue: string): boolean {
  const memory = /m=(\d+)/.exec(hashValue)
  const time = /t=(\d+)/.exec(hashValue)
  if (!memory || !time) return true
  return Number(memory[1]) < PARAMS.memoryCost || Number(time[1]) < PARAMS.timeCost
}

/**
 * Minimum password policy.
 *
 * Length over composition rules, deliberately: mandatory symbol-and-digit rules
 * push people towards `Password1!` and a sticky note, while length is the only
 * factor that reliably raises the search space. Breach-list checking belongs
 * here too and arrives with the auth provider integration.
 */
export const MIN_PASSWORD_LENGTH = 12

export function validatePasswordStrength(password: string): string | null {
  if (password.length < MIN_PASSWORD_LENGTH) {
    return `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`
  }
  if (password.length > 1024) {
    // Argon2 is memory-hard by design; an unbounded input is a cheap DoS.
    return 'Password must be at most 1024 characters.'
  }
  return null
}
