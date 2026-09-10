/**
 * Binding a unit of work to one tenant, at the database level.
 *
 * Row-level security is keyed on a session variable, and a session variable is
 * only meaningful on a single connection. Prisma pools connections and does not
 * pin one to a request, so the variable has to be set inside a transaction —
 * `SET LOCAL` is reverted at COMMIT or ROLLBACK, which is exactly the scoping
 * we want and the reason a leaked setting cannot contaminate the next request
 * that borrows the connection.
 *
 * The tenant-bound client is published through AsyncLocalStorage rather than
 * threaded through every signature. Services then read `context.prisma` and get
 * the transactional, tenant-scoped client without knowing it exists — so there
 * is no call site that can forget, and no second code path that quietly talks
 * to the unscoped pool.
 */
import { AsyncLocalStorage } from 'node:async_hooks'
import { ForbiddenError } from '@axon/core'
import type { PrismaClient } from '@prisma/client'
import type { TenantScope } from './tenant.js'

/** What Prisma hands a transaction callback: the client minus lifecycle methods. */
export type TransactionClient = Omit<
  PrismaClient,
  '$connect' | '$disconnect' | '$on' | '$transaction' | '$use' | '$extends'
>

const storage = new AsyncLocalStorage<TransactionClient>()

export interface WithTenantOptions {
  /**
   * A request-scoped transaction is held open for the duration of the handler,
   * so this is a ceiling on how long one request may hold a pooled connection —
   * not a target. Read-heavy handlers finish in milliseconds.
   */
  timeoutMs?: number
  maxWaitMs?: number
}

/**
 * Runs `fn` inside a transaction pinned to one organization.
 *
 * Everything inside sees only that tenant's rows, enforced by Postgres rather
 * than by the caller remembering a `where` clause (docs/axon.md §8.5 layer 2).
 */
export async function withTenant<T>(
  prisma: PrismaClient,
  scope: TenantScope,
  fn: (db: TransactionClient) => Promise<T>,
  options: WithTenantOptions = {},
): Promise<T> {
  if (!scope.organizationId) {
    throw new ForbiddenError('Cannot open a tenant-scoped transaction without an organization.')
  }

  return prisma.$transaction(
    async (tx) => {
      // Parameterised, not interpolated: the organization id arrives from a
      // session or an API key, and `set_config` with a spliced string would be
      // an injection point into the one control that stops cross-tenant reads.
      await tx.$executeRaw`SELECT set_config('app.organization_id', ${scope.organizationId}, true)`
      return storage.run(tx, () => fn(tx))
    },
    {
      timeout: options.timeoutMs ?? 15_000,
      maxWait: options.maxWaitMs ?? 5_000,
    },
  )
}

/**
 * The tenant-scoped client for the current unit of work, if there is one.
 *
 * Falls back to the pooled client, which under the application role sees
 * nothing at all — so a service reached outside a tenant context fails closed
 * with empty results rather than quietly reading across tenants.
 */
export function currentClient(fallback: PrismaClient): PrismaClient | TransactionClient {
  return storage.getStore() ?? fallback
}

/**
 * Runs `fn` with only self-visibility: the caller may read rows naming them,
 * and nothing else.
 *
 * This exists for exactly one situation — authentication, where the tenant is
 * derived from the user's memberships and therefore cannot be known yet. It
 * grants strictly less than a tenant scope, never more.
 */
export async function withUserScope<T>(
  prisma: PrismaClient,
  userId: string,
  fn: (db: TransactionClient) => Promise<T>,
): Promise<T> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.user_id', ${userId}, true)`
    return storage.run(tx, () => fn(tx))
  })
}

/**
 * Runs `fn` able to see one API key: the one whose hash is presented.
 *
 * The credential-lookup counterpart of `withUserScope`. An API key is consulted
 * to establish the tenant, so it cannot require the tenant to be established
 * already — and the alternative, giving the gateway the owner connection, would
 * put the authentication path outside row-level security entirely.
 */
export async function withApiKeyScope<T>(
  prisma: PrismaClient,
  tokenHash: string,
  fn: (db: TransactionClient) => Promise<T>,
): Promise<T> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.api_key_hash', ${tokenHash}, true)`
    return storage.run(tx, () => fn(tx))
  })
}

export function hasTenantContext(): boolean {
  return storage.getStore() !== undefined
}

/**
 * Escapes the tenant boundary. Platform-level work only: migrations, seeds,
 * super-admin queries, cross-tenant analytics.
 *
 * Named to be conspicuous in review and in a grep. Every call site should be
 * obviously platform code; if one is not, that is the bug.
 */
export async function withoutTenantScope<T>(
  prisma: PrismaClient,
  reason: string,
  fn: (db: PrismaClient) => Promise<T>,
): Promise<T> {
  if (!reason) throw new ForbiddenError('Unscoped database access requires a stated reason.')
  return fn(prisma)
}
