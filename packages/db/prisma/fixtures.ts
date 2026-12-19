/**
 * Deterministic fixture identifiers.
 *
 * Seeds must be idempotent (Phase 0 exit criterion), which means the same
 * logical row must get the same id on every run — so ids are DERIVED from a
 * stable name, not randomly generated. Same shape as a production id, so
 * nothing downstream can tell a fixture apart by format alone.
 */
import { createHash } from 'node:crypto'

const ENCODING = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'

export function fixtureId(prefix: string, name: string): string {
  const digest = createHash('sha256').update(`axon-fixture:${prefix}:${name}`).digest()
  let body = ''
  for (let i = 0; i < 26; i++) body += ENCODING[digest[i]! % 32]!
  return `${prefix}_${body}`
}

/** Fixed clock so seeded timestamps are stable across runs and machines. */
export const SEED_NOW = new Date('2026-08-25T10:00:00.000Z')

export function daysAgo(days: number, from: Date = SEED_NOW): Date {
  return new Date(from.getTime() - days * 24 * 60 * 60 * 1000)
}

export function minutesAgo(minutes: number, from: Date = SEED_NOW): Date {
  return new Date(from.getTime() - minutes * 60 * 1000)
}

/** Deterministic pseudo-random in [0,1) — varied fixtures, reproducible runs. */
export function seededRandom(seed: string): number {
  const digest = createHash('sha256').update(seed).digest()
  return digest.readUInt32BE(0) / 0xffffffff
}

export function pick<T>(items: readonly T[], seed: string): T {
  return items[Math.floor(seededRandom(seed) * items.length)]!
}
