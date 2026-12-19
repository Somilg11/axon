/**
 * Establishes who is calling, and which tenant they are acting within.
 *
 * This replaces the Phase 1 `x-axon-workspace-id` header, which was a
 * development affordance and explicitly not an authorization control. Nothing
 * downstream changed: handlers still read `request.tenant`, and now also
 * `request.auth`. That indirection was the whole point of building it that way.
 *
 * Two credential types, one resulting shape:
 *   · `Authorization: Bearer <session token>` — a human at a keyboard.
 *   · `Authorization: Bearer ax_live_…`       — a machine (Phase 3+ uses this
 *      for the MCP gateway; the parsing lives here so there is one door).
 *
 * Failures are uniformly 401 with no detail. Distinguishing "unknown session"
 * from "expired" from "revoked" tells whoever holds a stolen token which it is,
 * and no legitimate client behaves differently between them.
 */
import type { FastifyPluginAsync, FastifyRequest } from 'fastify'
import fp from 'fastify-plugin'
import { ForbiddenError, UnauthenticatedError } from '@axon/core'
import { hashToken, parseApiKeyEnvironment } from '@axon/crypto'
import type { AuthenticatedSession } from '@axon/auth'
import type { Principal } from '@axon/auth'
import { setContext } from '@axon/telemetry'
import { withApiKeyScope, withTenant, type TenantScope } from '@axon/db'

const AUTH_SESSION = Symbol('axon.auth')
const AUTH_TENANT = Symbol('axon.tenant')
const WORKSPACE_HEADER = 'x-axon-workspace'

export interface RequestAuth {
  kind: 'session' | 'api_key'
  principal: Principal
  session?: AuthenticatedSession
  apiKeyId?: string
  /** For the audit trail: who to record as the actor. */
  actorType: 'USER' | 'API_KEY'
  actorId: string
}

declare module 'fastify' {
  interface FastifyRequest {
    readonly auth: RequestAuth
    readonly tenant: TenantScope
  }
  interface FastifyContextConfig {
    /** Routes that must work before there is a session: login, health. */
    public?: boolean
    /**
     * Allows a session that has authenticated but not yet satisfied MFA.
     * Only the MFA challenge itself sets this.
     */
    allowPendingMfa?: boolean
  }
}

function bearerToken(request: FastifyRequest): string | null {
  const header = request.headers.authorization
  if (!header || Array.isArray(header)) return null
  const [scheme, value] = header.split(' ')
  return scheme?.toLowerCase() === 'bearer' && value ? value : null
}

const authenticationPlugin: FastifyPluginAsync = async (app) => {
  const { prisma, services } = app.axon

  app.decorateRequest('auth', {
    getter(this: FastifyRequest) {
      const auth = (this as unknown as Record<symbol, RequestAuth | undefined>)[AUTH_SESSION]
      if (!auth) throw new UnauthenticatedError('This request was not authenticated.')
      return auth
    },
  })

  app.decorateRequest('tenant', {
    getter(this: FastifyRequest) {
      const scope = (this as unknown as Record<symbol, TenantScope | undefined>)[AUTH_TENANT]
      // A getter that throws rather than a nullable field: a handler reading
      // this without authentication is a bug, and a silent null would become an
      // unscoped query instead of an error.
      if (!scope) throw new ForbiddenError('Tenant scope was not resolved for this request.')
      return scope
    },
  })

  app.addHook('onRequest', async (request) => {
    if (request.routeOptions?.config?.public) return

    const token = bearerToken(request)
    if (!token) throw new UnauthenticatedError('Authentication required.')

    const auth = parseApiKeyEnvironment(token)
      ? await authenticateApiKey(token)
      : await authenticateSession(token)

    // A half-authenticated session may do exactly one thing: finish the
    // challenge. Everything else is refused, including reads.
    if (
      auth.kind === 'session' &&
      auth.session?.mfaRequired &&
      !auth.session.mfaVerified &&
      !request.routeOptions?.config?.allowPendingMfa
    ) {
      throw new UnauthenticatedError('Multi-factor authentication is required.')
    }

    const store = request as unknown as Record<symbol, unknown>
    store[AUTH_SESSION] = auth
    store[AUTH_TENANT] = {
      organizationId: auth.principal.organizationId,
      ...(await resolveWorkspace(request, auth)),
    }

    setContext({
      organizationId: auth.principal.organizationId,
      userId: auth.principal.userId,
      actorType: auth.actorType === 'API_KEY' ? 'api_key' : 'user',
      actorId: auth.actorId,
    })
  })

  /**
   * Resolves the workspace a request is acting in, when it names one.
   *
   * This header existed in Phase 1 too, and was a development affordance: it was
   * *trusted*. Now it is a request, not an assertion — the workspace must exist
   * inside the authenticated organization, and the caller must hold a grant that
   * reaches it. An API key is narrower still: it can only ever act in the
   * workspace it was issued for, whatever the header says.
   */
  async function resolveWorkspace(
    request: FastifyRequest,
    auth: RequestAuth,
  ): Promise<{ workspaceId?: string }> {
    const raw = request.headers[WORKSPACE_HEADER]
    const requested = Array.isArray(raw) ? raw[0] : raw

    if (auth.kind === 'api_key') {
      const bound = auth.principal.memberships[0]?.workspaceId
      if (requested && bound && requested !== bound) {
        throw new ForbiddenError('This API key is bound to a different workspace.')
      }
      return bound ? { workspaceId: bound } : {}
    }

    if (!requested) return {}

    // Scoped to the authenticated organization, because row-level security
    // hides every workspace from an unscoped connection — including the one the
    // caller legitimately named.
    const workspace = await withTenant(
      prisma,
      { organizationId: auth.principal.organizationId },
      (db) =>
        db.workspace.findFirst({
          where: { id: requested, organizationId: auth.principal.organizationId },
          select: { id: true },
        }),
    )
    if (!workspace) {
      throw new ForbiddenError('Workspace not found in this organization.', {
        workspaceId: requested,
      })
    }

    // An organization-wide grant reaches every workspace; a workspace-scoped
    // one reaches only its own.
    const reachable = auth.principal.memberships.some(
      (grant) => !grant.workspaceId || grant.workspaceId === workspace.id,
    )
    if (!reachable) {
      throw new ForbiddenError('No membership reaches that workspace.', {
        workspaceId: requested,
      })
    }

    return { workspaceId: workspace.id }
  }

  async function authenticateSession(token: string): Promise<RequestAuth> {
    const session = await services.sessions.validate(token)
    return {
      kind: 'session',
      principal: session.principal,
      session,
      actorType: 'USER',
      actorId: session.userId,
    }
  }

  /**
   * API keys are workspace-scoped and carry their grants through the member who
   * created them — a key can never do more than its creator could.
   */
  async function authenticateApiKey(token: string): Promise<RequestAuth> {
    const tokenHash = hashToken(token)
    const key = await withApiKeyScope(prisma, tokenHash, (db) =>
      db.apiKey.findUnique({
        where: { tokenHash },
        select: {
          id: true,
          organizationId: true,
          workspaceId: true,
          scopes: true,
          revokedAt: true,
          expiresAt: true,
          createdById: true,
        },
      }),
    )

    const now = new Date()
    if (!key || key.revokedAt || (key.expiresAt && key.expiresAt <= now)) {
      throw new UnauthenticatedError('Authentication required.')
    }

    // Recorded without blocking the request; a failed touch must not fail a
    // legitimate call.
    void prisma.apiKey
      .update({ where: { id: key.id }, data: { lastUsedAt: now } })
      .catch(() => undefined)

    const memberships = key.createdById
      ? await prisma.membership.findMany({
          where: {
            userId: key.createdById,
            organizationId: key.organizationId,
            acceptedAt: { not: null },
          },
        })
      : []

    return {
      kind: 'api_key',
      apiKeyId: key.id,
      actorType: 'API_KEY',
      actorId: key.id,
      principal: {
        userId: key.createdById ?? key.id,
        organizationId: key.organizationId,
        memberships: memberships.map((membership) => ({
          role: membership.role,
          organizationId: membership.organizationId,
          // Narrowed to the key's own workspace, never wider than the key.
          workspaceId: key.workspaceId,
          queueId: membership.queueId,
          approvalCapMinor: membership.approvalCapMinor,
          piiAccess: membership.piiAccess,
        })),
      },
    }
  }
}

export default fp(authenticationPlugin, { name: 'authentication' })
