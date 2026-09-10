/**
 * The authorization decision.
 *
 * Every request runs two checks (docs/axon.md §8.4): the tenant scope carried
 * by the session, then a relation check on the specific object. Approval
 * additionally checks a numeric attribute — RBAC answers *who*, the attribute
 * answers *how much*.
 *
 * Deny by default. Every denial is returned with a stable reason and is logged
 * by the caller, because denials are how you find both bugs and attacks.
 */
import { ForbiddenError } from '@axon/core'
import type { Action, Permission, Resource } from './permissions.js'
import { ATTRIBUTE_GATED } from './permissions.js'
import { isAssignee, reachingGrants, type Principal, type ResourceRef } from './relations.js'
import { ROLE_PERMISSIONS, type Role } from './roles.js'

export interface AuthorizationRequest {
  principal: Principal
  resource: ResourceRef
  action: Action
  /** For `refund:approve`: the amount, checked against `approvalCapMinor`. */
  amountMinor?: number
}

export interface AuthorizationDecision {
  allowed: boolean
  /** Stable identifier for the rule that decided, for logs and tests. */
  reason: string
  /** Which grant permitted it — useful in an audit record. */
  viaRole?: Role
  message?: string
}

const allow = (reason: string, viaRole: Role): AuthorizationDecision => ({
  allowed: true,
  reason,
  viaRole,
})

const deny = (reason: string, message: string): AuthorizationDecision => ({
  allowed: false,
  reason,
  message,
})

export function authorize(request: AuthorizationRequest): AuthorizationDecision {
  const { principal, resource, action } = request
  const required = `${resource.type as Resource}:${action}` as Permission

  // 1. Tenant scope. The session says which organization it is acting within;
  //    an object from another one is out of reach regardless of role.
  if (principal.organizationId !== resource.organizationId) {
    return deny('cross_tenant', 'Resource belongs to another organization.')
  }

  // 2. Relation: which of this principal's grants reach this object at all.
  //
  // Assignment is itself a relation. Being assigned a ticket extends the reach
  // of the grants this person already holds in the organization — it does NOT
  // grant new capability, so an assigned VIEWER still cannot write. Without
  // this, a cross-queue reassignment would need a membership change, and in
  // practice someone would hand out workspace-wide access to avoid the friction.
  const assigned = isAssignee(principal, resource)
  const grants = assigned
    ? principal.memberships.filter((grant) => grant.organizationId === resource.organizationId)
    : reachingGrants(principal, resource)

  if (grants.length === 0) {
    return deny('no_grant_reaches_resource', 'No membership grants access to this resource.')
  }

  // 3. Role capability, among the grants that reach it.
  const capable = grants.find((grant) => ROLE_PERMISSIONS[grant.role].includes(required))

  if (!capable) {
    return deny('role_lacks_permission', `No role in scope grants ${required}.`)
  }

  // 4. Attribute gates. A role may carry the permission and still be bounded by
  //    a number or a flag — this is where "how much" is answered.
  if (ATTRIBUTE_GATED.includes(required)) {
    if (required === 'pii:read' && !capable.piiAccess) {
      return deny(
        'pii_access_not_granted',
        'Viewing unredacted customer data requires the pii_access attribute.',
      )
    }

    if (required === 'refund:approve') {
      const cap = capable.approvalCapMinor
      if (cap === null || cap === undefined) {
        return deny('no_approval_cap', 'This member has no approval authority.')
      }
      if (request.amountMinor === undefined) {
        // Refusing rather than assuming: an approval check without an amount is
        // a caller bug, and defaulting it either way is the wrong answer.
        return deny('amount_required', 'An amount is required to authorize an approval.')
      }
      if (request.amountMinor > cap) {
        return deny(
          'exceeds_approval_cap',
          `Amount ${request.amountMinor} exceeds this member's cap of ${cap} minor units.`,
        )
      }
    }
  }

  return allow('granted', capable.role)
}

/** Throwing form for route handlers. The caller logs the denial before this. */
export function assertAuthorized(request: AuthorizationRequest): AuthorizationDecision {
  const decision = authorize(request)
  if (!decision.allowed) {
    throw new ForbiddenError(decision.message ?? 'Not permitted.', {
      reason: decision.reason,
      action: request.action,
      resourceType: request.resource.type,
      resourceId: request.resource.id,
    })
  }
  return decision
}

/** The largest amount this principal may approve on this object, if any. */
export function approvalCapFor(principal: Principal, resource: ResourceRef): number | null {
  const caps = reachingGrants(principal, resource)
    .filter((grant) => ROLE_PERMISSIONS[grant.role].includes('refund:approve'))
    .map((grant) => grant.approvalCapMinor)
    .filter((cap): cap is number => typeof cap === 'number')

  return caps.length > 0 ? Math.max(...caps) : null
}
