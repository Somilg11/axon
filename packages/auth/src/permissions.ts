/**
 * The permission vocabulary.
 *
 * Permissions are `resource:action` strings rather than free-form booleans so
 * that the authorization matrix is enumerable — which is what makes the Phase 2
 * exit criterion ("every role × every resource, allowed/denied, asserted")
 * mechanically checkable rather than a matter of reading code carefully.
 *
 * Deny by default everywhere: a permission absent from a role's set is denied,
 * and there is no wildcard that grants something not listed here.
 */

export const RESOURCES = [
  'organization',
  'workspace',
  'team',
  'queue',
  'member',
  'apikey',
  'customer',
  'conversation',
  'message',
  'order',
  'payment',
  'refund',
  'knowledge',
  'run',
  'tool',
  'policy',
  'autonomy',
  'audit',
  'billing',
  'analytics',
  'pii',
] as const

export type Resource = (typeof RESOURCES)[number]

export const ACTIONS = ['read', 'write', 'delete', 'approve', 'execute', 'export'] as const
export type Action = (typeof ACTIONS)[number]

export type Permission = `${Resource}:${Action}`

export const permission = (resource: Resource, action: Action): Permission =>
  `${resource}:${action}`

/**
 * Permissions that must never be granted by a role alone.
 *
 * `pii:read` is gated by the `piiAccess` attribute and audited on every use;
 * `refund:approve` is additionally bounded by `approvalCapMinor`. Roles answer
 * *who*, attributes answer *how much* — collapsing them produces role names
 * like SUPPORT_LEAD_TIER_3 and an authorization model nobody can reason about.
 */
export const ATTRIBUTE_GATED: readonly Permission[] = ['pii:read', 'refund:approve']
