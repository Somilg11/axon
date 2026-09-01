/**
 * Tenant scoping.
 *
 * docs/axon.md §8.5 layer 1: "every query is built through a tenant-scoped
 * repository that requires organization_id; a raw query without it fails a lint
 * rule in CI". This is that repository's foundation.
 *
 * Phase 0 gives it a type-level shape and a runtime guard. Phase 2 adds the
 * Postgres RLS backstop and the CI lint rule, at which point neither layer is
 * load-bearing alone — which is the entire point of defence in depth.
 */
import { ForbiddenError } from '@axon/core'

export interface TenantScope {
  organizationId: string
  workspaceId?: string
}

/** Every tenant-scoped model exposes these columns. */
export interface TenantScopedRow {
  organizationId: string
  workspaceId?: string | null
}

/**
 * Builds the mandatory `where` fragment. Call sites spread it into every query:
 *
 *   prisma.order.findMany({ where: { ...tenantWhere(scope), status: 'CONFIRMED' } })
 */
export function tenantWhere(scope: TenantScope): { organizationId: string; workspaceId?: string } {
  if (!scope.organizationId) {
    throw new ForbiddenError('Tenant scope is required for this query.', { scope })
  }
  return scope.workspaceId
    ? { organizationId: scope.organizationId, workspaceId: scope.workspaceId }
    : { organizationId: scope.organizationId }
}

/**
 * Read-side assertion for anything that escaped the scoped path (raw SQL, a
 * cache hit, a join that widened). Cheap, and it turns a silent cross-tenant
 * leak into a loud 403.
 */
export function assertTenantOwnership<T extends TenantScopedRow>(row: T, scope: TenantScope): T {
  if (row.organizationId !== scope.organizationId) {
    throw new ForbiddenError('Cross-tenant access denied.', {
      expected: scope.organizationId,
      actual: row.organizationId,
    })
  }
  if (scope.workspaceId && row.workspaceId && row.workspaceId !== scope.workspaceId) {
    throw new ForbiddenError('Cross-workspace access denied.', {
      expected: scope.workspaceId,
      actual: row.workspaceId,
    })
  }
  return row
}

export function assertTenantOwnershipAll<T extends TenantScopedRow>(
  rows: T[],
  scope: TenantScope,
): T[] {
  for (const row of rows) assertTenantOwnership(row, scope)
  return rows
}
