/**
 * Append-only, hash-chained audit log (docs/axon.md §13.6).
 *
 * Each row's hash covers its own content AND the previous row's hash, so the
 * rows form a chain. Altering row N invalidates every hash after it, which
 * turns "someone edited the audit log" from an undetectable act into an
 * arithmetic certainty. Deleting a row breaks the chain at the same place.
 *
 * Three properties hold this together:
 *
 *   1. **The database refuses UPDATE and DELETE** to the application role (see
 *      the row-level-security migration). The chain detects tampering; the
 *      grant prevents it. Detection alone is a smoke alarm with no fire door.
 *
 *   2. **Chains are per-organization.** A single global chain would be stronger
 *      cryptographically, but a tenant cannot read other tenants' rows under
 *      RLS, so they could never verify it — and an audit log the subject cannot
 *      verify is not evidence, it is a claim.
 *
 *   3. **Appends serialise on an advisory lock.** Two concurrent writers that
 *      both read the same `prevHash` would fork the chain into two branches,
 *      and verification would fail forever afterwards on rows nobody touched.
 */
import { createHash } from 'node:crypto'
import { newId, redact } from '@axon/core'
import type { PrismaClient } from '@prisma/client'
import type { TransactionClient } from './rls.js'

export type AuditActorType = 'USER' | 'API_KEY' | 'AGENT' | 'SYSTEM'

export interface AuditEntry {
  organizationId?: string | null
  workspaceId?: string | null
  actorType: AuditActorType
  actorId?: string | null
  /** Dot-scoped and stable, e.g. `refund.created`, `member.role_changed`. */
  action: string
  targetType?: string | null
  targetId?: string | null
  before?: unknown
  after?: unknown
  /** The policy rule that permitted or denied, when there was one. */
  policyRuleId?: string | null
  requestId?: string | null
  ip?: string | null
  userAgent?: string | null
}

type Db = PrismaClient | TransactionClient

/**
 * A separator that cannot occur inside the values being joined.
 *
 * Without one, `("a", "bc")` and `("ab", "c")` hash identically — an attacker
 * who controls two adjacent fields could move content between them and leave
 * the hash unchanged.
 */
const FIELD_SEPARATOR = '\x1f'

/**
 * Canonical JSON: keys sorted, no incidental whitespace.
 *
 * The `before`/`after` columns are `jsonb`, and Postgres does NOT preserve key
 * order in that type — it normalises on write. Hashing `JSON.stringify(value)`
 * therefore produces one digest on the way in and a different one on the way
 * out, and every chain verifies as tampered. The bug looks like a security
 * failure and is really a serialization detail, which is exactly why it is
 * worth writing down here.
 */
function canonicalJson(value: unknown): string {
  if (value === null || value === undefined) return 'null'
  if (typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`

  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, item]) => item !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`)
  return `{${entries.join(',')}}`
}

/**
 * Everything that goes into a row's hash.
 *
 * Field order is fixed and explicit rather than derived from object key order,
 * because JSON key order is not guaranteed and a hash depending on it would
 * fail verification for reasons unrelated to tampering.
 */
function computeHash(
  entry: AuditEntry,
  id: string,
  timestamp: Date,
  prevHash: string | null,
): string {
  const canonical = [
    prevHash ?? '',
    id,
    timestamp.toISOString(),
    entry.organizationId ?? '',
    entry.workspaceId ?? '',
    entry.actorType,
    entry.actorId ?? '',
    entry.action,
    entry.targetType ?? '',
    entry.targetId ?? '',
    canonicalJson(entry.before ?? null),
    canonicalJson(entry.after ?? null),
    entry.policyRuleId ?? '',
  ].join(FIELD_SEPARATOR)

  return createHash('sha256').update(canonical).digest('hex')
}

/** Stable 64-bit lock key derived from the chain's owner. */
function lockKey(organizationId: string | null | undefined): bigint {
  const digest = createHash('sha256')
    .update(`audit-chain:${organizationId ?? 'platform'}`)
    .digest()
  return digest.readBigInt64BE(0)
}

/**
 * Appends one row and returns it.
 *
 * MUST be called inside the same transaction as the change it records. An audit
 * row that commits when the change rolls back is a lie in the ledger, and one
 * that is skipped when the change commits is a SEV1 (§14.1).
 */
export async function appendAudit(db: Db, entry: AuditEntry) {
  // Held for the rest of the transaction. Serialises appends on this chain
  // without blocking any other chain or any other table.
  await db.$executeRaw`SELECT pg_advisory_xact_lock(${lockKey(entry.organizationId)}::bigint)`

  const previous = await db.auditLog.findFirst({
    where: { organizationId: entry.organizationId ?? null },
    orderBy: { createdAt: 'desc' },
    select: { hash: true },
  })

  const id = newId('aud')
  const createdAt = new Date()
  const prevHash = previous?.hash ?? null

  // Redacted at the emitter, like every other sink. An audit log holding a
  // customer's card number is a liability, not evidence (§13.2).
  const safe: AuditEntry = {
    ...entry,
    before: entry.before === undefined ? undefined : redact(entry.before),
    after: entry.after === undefined ? undefined : redact(entry.after),
  }

  return db.auditLog.create({
    data: {
      id,
      organizationId: safe.organizationId ?? null,
      workspaceId: safe.workspaceId ?? null,
      actorType: safe.actorType,
      actorId: safe.actorId ?? null,
      action: safe.action,
      targetType: safe.targetType ?? null,
      targetId: safe.targetId ?? null,
      before: (safe.before ?? null) as never,
      after: (safe.after ?? null) as never,
      policyRuleId: safe.policyRuleId ?? null,
      requestId: safe.requestId ?? null,
      ip: safe.ip ?? null,
      userAgent: safe.userAgent ?? null,
      prevHash,
      hash: computeHash(safe, id, createdAt, prevHash),
      createdAt,
    },
  })
}

export interface ChainVerification {
  valid: boolean
  rowsChecked: number
  /** The first row that fails, and why. Everything after it is suspect too. */
  brokenAt?: {
    id: string
    createdAt: Date
    problem: 'hash_mismatch' | 'broken_link'
  }
}

/**
 * Recomputes the chain and reports the first row that does not match.
 *
 * `hash_mismatch` means a row's own content was altered. `broken_link` means a
 * row was inserted or removed — its recorded predecessor is not the row that
 * actually precedes it.
 */
export async function verifyAuditChain(
  db: Db,
  organizationId: string | null,
  options: { limit?: number } = {},
): Promise<ChainVerification> {
  const rows = await db.auditLog.findMany({
    where: { organizationId },
    orderBy: { createdAt: 'asc' },
    ...(options.limit ? { take: options.limit } : {}),
  })

  let expectedPrev: string | null = null

  for (const [index, row] of rows.entries()) {
    if (row.prevHash !== expectedPrev) {
      return {
        valid: false,
        rowsChecked: index,
        brokenAt: { id: row.id, createdAt: row.createdAt, problem: 'broken_link' },
      }
    }

    const recomputed = computeHash(
      {
        organizationId: row.organizationId,
        workspaceId: row.workspaceId,
        actorType: row.actorType as AuditActorType,
        actorId: row.actorId,
        action: row.action,
        targetType: row.targetType,
        targetId: row.targetId,
        before: row.before,
        after: row.after,
        policyRuleId: row.policyRuleId,
      },
      row.id,
      row.createdAt,
      row.prevHash,
    )

    if (recomputed !== row.hash) {
      return {
        valid: false,
        rowsChecked: index,
        brokenAt: { id: row.id, createdAt: row.createdAt, problem: 'hash_mismatch' },
      }
    }

    expectedPrev = row.hash
  }

  return { valid: true, rowsChecked: rows.length }
}
