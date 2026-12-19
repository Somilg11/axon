/**
 * Roles and what each may do (docs/axon.md §8.2).
 *
 * Two things this table deliberately does NOT encode:
 *
 *   * **Object scope.** `SUPPORT_AGENT` holding `conversation:write` does not
 *     mean every conversation — it means the ones their membership reaches.
 *     That is the relation check (`relations.ts`), applied after this one.
 *   * **Magnitude.** `SUPPORT_LEAD` holding `refund:approve` says nothing about
 *     how large a refund. That is `approvalCapMinor`, checked separately.
 *
 * Keeping all three apart is what stops the role list from turning into a
 * combinatorial explosion of tiers.
 */
import type { Permission, Resource } from './permissions.js'

export const ROLES = [
  'ORG_OWNER',
  'ORG_ADMIN',
  'BILLING_MANAGER',
  'WORKSPACE_ADMIN',
  'AUTOMATION_ENGINEER',
  'SUPPORT_LEAD',
  'SUPPORT_AGENT',
  'KNOWLEDGE_MANAGER',
  'QA_REVIEWER',
  'ANALYST',
  'DEVELOPER',
  'VIEWER',
] as const

export type Role = (typeof ROLES)[number]

const all = (resource: Resource): Permission[] => [
  `${resource}:read`,
  `${resource}:write`,
  `${resource}:delete`,
]

const readOnly: Permission[] = [
  'workspace:read',
  'queue:read',
  'customer:read',
  'conversation:read',
  'message:read',
  'order:read',
  'payment:read',
  'refund:read',
  'knowledge:read',
  'run:read',
  'analytics:read',
]

const supportWork: Permission[] = [
  ...readOnly,
  'conversation:write',
  'message:write',
  'order:write',
  'refund:write',
  'run:execute',
]

/**
 * Role → permissions.
 *
 * Written as explicit sets rather than an inheritance chain. Inheritance reads
 * elegantly and then, one refactor later, silently grants a junior role
 * something a senior role gained — and nobody notices because the grant is not
 * written anywhere. Duplication here is a feature: the matrix test enumerates
 * this table, so an accidental grant shows up as a failing assertion.
 */
export const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  ORG_OWNER: [
    ...all('organization'),
    ...all('workspace'),
    ...all('team'),
    ...all('queue'),
    ...all('member'),
    ...all('apikey'),
    ...all('customer'),
    ...all('conversation'),
    ...all('knowledge'),
    ...all('tool'),
    ...all('policy'),
    'message:write',
    'message:read',
    'order:read',
    'order:write',
    'payment:read',
    'refund:read',
    'refund:write',
    'refund:approve',
    'run:read',
    'run:execute',
    'autonomy:read',
    'autonomy:write',
    'audit:read',
    'audit:export',
    'billing:read',
    'billing:write',
    'analytics:read',
    'analytics:export',
    'pii:read',
  ],

  // Everything except the billing instrument and organization deletion (§8.2).
  ORG_ADMIN: [
    'organization:read',
    'organization:write',
    ...all('workspace'),
    ...all('team'),
    ...all('queue'),
    ...all('member'),
    ...all('apikey'),
    ...all('customer'),
    ...all('conversation'),
    ...all('knowledge'),
    ...all('tool'),
    ...all('policy'),
    'message:read',
    'message:write',
    'order:read',
    'order:write',
    'payment:read',
    'refund:read',
    'refund:write',
    'refund:approve',
    'run:read',
    'run:execute',
    'autonomy:read',
    'autonomy:write',
    'audit:read',
    'audit:export',
    'billing:read',
    'analytics:read',
    'analytics:export',
    'pii:read',
  ],

  // Wallet, invoices, plans, budgets — and NO ticket content. The separation is
  // the point: finance does not need to read customer conversations, so it
  // cannot.
  BILLING_MANAGER: [
    'organization:read',
    'workspace:read',
    'billing:read',
    'billing:write',
    'analytics:read',
  ],

  WORKSPACE_ADMIN: [
    'workspace:read',
    'workspace:write',
    ...all('team'),
    ...all('queue'),
    ...all('member'),
    ...all('apikey'),
    ...all('customer'),
    ...all('conversation'),
    ...all('knowledge'),
    ...all('tool'),
    ...all('policy'),
    'message:read',
    'message:write',
    'order:read',
    'order:write',
    'payment:read',
    'refund:read',
    'refund:write',
    'refund:approve',
    'run:read',
    'run:execute',
    'autonomy:read',
    'autonomy:write',
    'audit:read',
    'analytics:read',
    'pii:read',
  ],

  // Agent config, prompts, tool grants, policy thresholds. Notably NOT
  // `autonomy:write` above L3 — the spec requires workspace_admin approval to
  // go further, which the policy engine enforces in Phase 8.
  AUTOMATION_ENGINEER: [
    ...readOnly,
    'tool:read',
    'tool:write',
    'policy:read',
    'policy:write',
    'autonomy:read',
    'autonomy:write',
    'run:read',
    'knowledge:read',
  ],

  SUPPORT_LEAD: [
    ...supportWork,
    'refund:approve',
    'queue:write',
    'member:read',
    'audit:read',
    'customer:write',
    'pii:read',
  ],

  SUPPORT_AGENT: [...supportWork, 'customer:write'],

  KNOWLEDGE_MANAGER: [...readOnly, ...all('knowledge')],

  // Scores runs; deliberately cannot act on them. A reviewer who can also fix
  // the thing they are reviewing is not an independent check.
  QA_REVIEWER: [...readOnly, 'run:read', 'analytics:read'],

  ANALYST: [...readOnly, 'analytics:read', 'analytics:export'],

  DEVELOPER: [
    'workspace:read',
    ...all('apikey'),
    'tool:read',
    'tool:write',
    'run:read',
    'knowledge:read',
    'analytics:read',
  ],

  VIEWER: readOnly,
}

/** Roles that require TOTP before they may act (§8.6). */
export const PRIVILEGED_ROLES: readonly Role[] = [
  'ORG_OWNER',
  'ORG_ADMIN',
  'BILLING_MANAGER',
  'WORKSPACE_ADMIN',
  'AUTOMATION_ENGINEER',
  'SUPPORT_LEAD',
  'DEVELOPER',
]

export function isPrivilegedRole(role: Role): boolean {
  return PRIVILEGED_ROLES.includes(role)
}

export function roleHasPermission(role: Role, required: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(required)
}
