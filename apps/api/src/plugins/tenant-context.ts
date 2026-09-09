/**
 * Resolves the tenant scope for a request.
 *
 * PHASE 1: read from the `x-axon-workspace-id` header. This is a development
 * affordance, NOT an authorization mechanism — anyone can send any header, and
 * that is fine for a phase with no auth at all. Phase 2 replaces the *source*
 * of the scope (session, API key, OpenFGA relation check) without touching a
 * single call site, because everything downstream reads `request.tenant`
 * rather than the header.
 *
 * That indirection is the entire point of doing this now: retrofitting tenancy
 * is the single most expensive mistake in this category of product (§22 P2).
 */
import type { FastifyPluginAsync, FastifyRequest } from 'fastify'
import fp from 'fastify-plugin'
import { ForbiddenError, ID_PREFIX, ValidationError, isValidId } from '@axon/core'
import { setContext } from '@axon/telemetry'
import type { TenantScope } from '@axon/db'

const HEADER = 'x-axon-workspace-id'
const TENANT = Symbol('axon.tenant')

declare module 'fastify' {
  interface FastifyRequest {
    /** Throws if the route did not require a tenant — never silently undefined. */
    readonly tenant: TenantScope
  }
  interface FastifyContextConfig {
    /** Routes opt OUT of tenant scoping; the default is to require it. */
    tenantOptional?: boolean
  }
}

const tenantContextPlugin: FastifyPluginAsync = async (app) => {
  // Declared as a getter that throws rather than defaulted to null: a route
  // that reads `request.tenant` without the hook having run is a bug, and a
  // silent `null` turns it into an unscoped query instead of an error.
  app.decorateRequest('tenant', {
    getter(this: FastifyRequest) {
      const scope = (this as unknown as Record<symbol, TenantScope | undefined>)[TENANT]
      if (!scope) {
        throw new ForbiddenError('Tenant scope was not resolved for this request.')
      }
      return scope
    },
  })

  app.addHook('onRequest', async (request) => {
    if (request.routeOptions?.config?.tenantOptional) return
    if (!request.url.startsWith('/v1')) return

    const raw = request.headers[HEADER]
    const workspaceId = Array.isArray(raw) ? raw[0] : raw

    if (!workspaceId) {
      throw new ValidationError(`Missing ${HEADER} header.`, undefined, { header: HEADER })
    }
    if (!isValidId(workspaceId, ID_PREFIX.workspace)) {
      throw new ValidationError(`${HEADER} is not a valid workspace identifier.`)
    }

    const workspace = await request.server.axon.prisma.workspace.findUnique({
      where: { id: workspaceId },
      select: { id: true, organizationId: true },
    })

    // Deny by default: an unknown workspace is a 403, not a 404. Distinguishing
    // them would let a caller enumerate which workspace ids exist.
    if (!workspace) {
      throw new ForbiddenError('Workspace not found or not permitted.', { workspaceId })
    }

    ;(request as unknown as Record<symbol, TenantScope>)[TENANT] = {
      organizationId: workspace.organizationId,
      workspaceId: workspace.id,
    }

    // Every log line, span, and audit row for the rest of this request now
    // carries the tenant without anyone having to pass it along.
    setContext({ organizationId: workspace.organizationId, workspaceId: workspace.id })
  })
}

export default fp(tenantContextPlugin, { name: 'tenant-context' })
