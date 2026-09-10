/**
 * Authorization, in two stages.
 *
 * **Coarse, in a hook**: does this principal hold the permission *anywhere* in
 * the organization? Cheap, needs no database read, and rejects the obviously
 * wrong caller before a handler runs.
 *
 * **Fine, in the handler**: once the object is loaded, does a grant reach *this*
 * object — the right workspace, the right queue, or an assignment? That check
 * cannot happen in a hook because the object does not exist yet.
 *
 * Only the second is sufficient on its own, which is why the coarse stage is an
 * optimisation rather than the control. Every denial is logged and audited:
 * denials are how you find both bugs and attacks (§8.4).
 */
import type { FastifyPluginAsync, FastifyRequest } from 'fastify'
import fp from 'fastify-plugin'
import { ForbiddenError } from '@axon/core'
import {
  authorize,
  type Action,
  type Permission,
  type ResourceRef,
  ROLE_PERMISSIONS,
} from '@axon/auth'
import { authorizationDenialsTotal } from '@axon/telemetry'

declare module 'fastify' {
  interface FastifyContextConfig {
    /** Coarse gate: the permission this route needs somewhere in the org. */
    permission?: Permission
    /** Privileged routes require a recent re-authentication (§8.6). */
    requireReauth?: boolean
  }
  interface FastifyRequest {
    /** Fine-grained check, once the object is in hand. */
    authorizeResource(action: Action, resource: ResourceRef, amountMinor?: number): void
  }
}

const authorizationPlugin: FastifyPluginAsync = async (app) => {
  app.decorate('recordDenial', recordDenial)

  app.decorateRequest(
    'authorizeResource',
    function (this: FastifyRequest, action: Action, resource: ResourceRef, amountMinor?: number) {
      const decision = authorize({
        principal: this.auth.principal,
        resource,
        action,
        ...(amountMinor === undefined ? {} : { amountMinor }),
      })

      if (!decision.allowed) {
        recordDenial(this, `${resource.type}:${action}`, decision.reason)
        throw new ForbiddenError(decision.message ?? 'Not permitted.', {
          reason: decision.reason,
          action,
          resourceType: resource.type,
          resourceId: resource.id,
        })
      }
    },
  )

  app.addHook('preHandler', async (request) => {
    const config = request.routeOptions?.config
    if (!config?.permission) return

    const held = request.auth.principal.memberships.some((grant) =>
      ROLE_PERMISSIONS[grant.role].includes(config.permission!),
    )

    if (!held) {
      recordDenial(request, config.permission, 'role_lacks_permission')
      throw new ForbiddenError('Not permitted.', { permission: config.permission })
    }

    // Re-authentication for privileged actions: rotating keys, changing
    // autonomy, approving a high-risk action (§8.6). A session that has been
    // open for hours must prove the human is still there.
    if (config.requireReauth) {
      const session = request.auth.session
      if (!session || !app.axon.services.sessions.isReauthFresh(session)) {
        recordDenial(request, config.permission, 'reauth_required')
        throw new ForbiddenError('Re-authentication is required for this action.', {
          reason: 'reauth_required',
        })
      }
    }
  })
}

function recordDenial(request: FastifyRequest, permission: string, reason: string): void {
  authorizationDenialsTotal.inc({
    actor_type: request.auth?.actorType ?? 'unknown',
    resource: permission.split(':')[0] ?? 'unknown',
  })

  // Logged at warn, not error: a denial is an expected outcome of a
  // deny-by-default system, and treating each one as an incident trains people
  // to ignore the alert that matters. The Safety Console (§10.4) aggregates
  // these; a spike is what deserves attention, not a single line.
  request.log.warn(
    {
      permission,
      reason,
      actorType: request.auth?.actorType,
      actorId: request.auth?.actorId,
      route: request.routeOptions?.url,
    },
    'authorization denied',
  )
}

export default fp(authorizationPlugin, { name: 'authorization', dependencies: ['authentication'] })
