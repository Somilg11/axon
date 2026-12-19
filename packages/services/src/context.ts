import {
  currentClient,
  hasTenantContext,
  type PrismaClient,
  type TenantScope,
  type TransactionClient,
} from '@axon/db'
import { ValidationError, systemClock, type Clock } from '@axon/core'

/**
 * What every service needs, and nothing more.
 *
 * `prisma` is a GETTER, not a field. Inside a tenant-scoped transaction it
 * resolves to the transactional client bound to that organization; outside one
 * it falls back to the pool, which under the application role sees no rows at
 * all. Services therefore get row-level security for free and cannot opt out of
 * it by accident — there is no second handle to the database for them to reach.
 *
 * The clock is injected so refund windows, SLA timers, and stall detection are
 * testable without sleeping.
 */
export interface ServiceContext {
  readonly prisma: PrismaClient | TransactionClient
  readonly clock: Clock
  /**
   * Runs `fn` atomically.
   *
   * Inside a request the tenant transaction already provides atomicity, and
   * Postgres has no nested transactions — so this runs inline rather than
   * opening a second one. Outside a request (a worker, a script) it opens its
   * own. Services therefore express *what must be atomic* without knowing
   * which of the two situations they are in.
   */
  atomic<T>(fn: (db: PrismaClient | TransactionClient) => Promise<T>): Promise<T>
}

export function createServiceContext(
  prisma: PrismaClient,
  clock: Clock = systemClock,
): ServiceContext {
  return {
    get prisma() {
      return currentClient(prisma)
    },
    clock,
    atomic<T>(fn: (db: PrismaClient | TransactionClient) => Promise<T>): Promise<T> {
      const client = currentClient(prisma)
      return hasTenantContext() ? fn(client) : prisma.$transaction((tx) => fn(tx))
    },
  }
}

export type { TenantScope }

/**
 * Who performed a write, for the audit row.
 *
 * Every mutating service method takes this. It is not optional in practice —
 * a write without an actor produces an audit row that proves nothing, and a
 * missing audit row for a write is a SEV1 (§14.1).
 */
export interface ActorRef {
  type: 'USER' | 'API_KEY' | 'AGENT' | 'SYSTEM'
  id: string
}

export interface WriteOptions {
  actor?: ActorRef
  requestId?: string
}

/**
 * A workspace, or a clear error saying one is needed.
 *
 * Rows that have no parent to inherit from — a new customer, a new conversation
 * — must be filed somewhere, and the tenant scope carries only the
 * organization. Callers supply the workspace explicitly and it is validated
 * against their grants; the alternative, guessing a default, silently files
 * data in the wrong place and is discovered months later.
 */
export function requireWorkspace(scope: TenantScope): string {
  if (!scope.workspaceId) {
    throw new ValidationError(
      'A workspace is required for this operation. Supply the x-axon-workspace header.',
      undefined,
      { header: 'x-axon-workspace' },
    )
  }
  return scope.workspaceId
}
