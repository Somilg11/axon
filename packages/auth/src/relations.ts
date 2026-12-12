/**
 * Object-level authorization — the relation check (docs/axon.md §8.4).
 *
 * Roles answer "may someone of this kind do this at all". Relations answer "may
 * THIS person do it to THIS object". Both must pass; either alone is a hole.
 *
 * The vocabulary below mirrors the Zanzibar-style model in §8.4 —
 * `organization → workspace → queue → ticket → run`, with authority flowing
 * down the chain — so that the evaluation strategy can change without the call
 * sites changing.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * WHY THIS IS EVALUATED IN PROCESS RATHER THAN IN OpenFGA
 *
 * Every relation AXON currently needs is derivable from rows we already own:
 * a membership names a user, a scope, and a role, and an object names its
 * workspace and queue. Putting that in an external authorization service means
 * dual writes — every membership change has to land in two systems — and a
 * failed second write leaves permissions disagreeing with the database, which
 * is a worse failure than the one being solved.
 *
 * OpenFGA earns its place when relations stop being derivable: temporary
 * grants, cross-workspace delegation, per-object sharing (§8.4's "a workspace
 * they were temporarily granted"). None of those exist yet. The interface here
 * is deliberately shaped so that day is a strategy swap behind
 * `checkRelation`, not a rewrite of every call site.
 * ─────────────────────────────────────────────────────────────────────────
 */
import type { Role } from './roles.js'

export type ObjectType =
  | 'pii'
  | 'organization'
  | 'workspace'
  | 'queue'
  | 'conversation'
  | 'run'
  | 'customer'
  | 'order'
  | 'payment'
  | 'refund'
  | 'knowledge'

/** The object being acted on, reduced to what authorization needs. */
export interface ResourceRef {
  type: ObjectType
  id?: string
  organizationId: string
  workspaceId?: string | null
  queueId?: string | null
  /** For conversations: who it is assigned to. */
  assigneeId?: string | null
}

/** One row of the membership table, as authorization sees it. */
export interface MembershipGrant {
  role: Role
  organizationId: string
  /** Null means the grant covers the whole organization. */
  workspaceId?: string | null
  /** Null means the grant covers the whole workspace. */
  queueId?: string | null
  approvalCapMinor?: number | null
  piiAccess?: boolean
}

export interface Principal {
  userId: string
  /** The organization this session is acting within. */
  organizationId: string
  memberships: readonly MembershipGrant[]
}

/**
 * Does this grant reach this object?
 *
 * Authority flows DOWN the hierarchy and never sideways or up: an
 * organization-wide grant reaches every workspace, a workspace grant reaches
 * every queue within it, and a queue grant reaches only that queue. A grant
 * scoped to queue A never reaches queue B, however senior the role.
 */
export function grantReaches(grant: MembershipGrant, resource: ResourceRef): boolean {
  if (grant.organizationId !== resource.organizationId) return false

  // Organization-wide grant: reaches everything inside it.
  if (!grant.workspaceId) return true

  // Workspace-scoped grant: the object must be in that workspace.
  if (!resource.workspaceId || grant.workspaceId !== resource.workspaceId) return false

  // Workspace-wide grant: reaches every queue within.
  if (!grant.queueId) return true

  // Queue-scoped grant: the object must sit in that queue. An object with no
  // queue is unrouted, and a queue-scoped member has no claim on it.
  return Boolean(resource.queueId) && grant.queueId === resource.queueId
}

/** The grants that reach this object, strongest scope first. */
export function reachingGrants(principal: Principal, resource: ResourceRef): MembershipGrant[] {
  return principal.memberships.filter((grant) => grantReaches(grant, resource))
}

/**
 * Assignment as a relation.
 *
 * An agent assigned a ticket can work it even when their membership is scoped
 * to a different queue — otherwise every reassignment across queues would need
 * a membership change, and in practice someone would grant workspace-wide
 * access to avoid the friction.
 */
export function isAssignee(principal: Principal, resource: ResourceRef): boolean {
  return Boolean(resource.assigneeId) && resource.assigneeId === principal.userId
}
