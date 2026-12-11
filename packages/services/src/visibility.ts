import { ROLE_PERMISSIONS, type Permission, type Principal } from '@axon/auth'
import type { Prisma } from '@axon/db'

/** Translate the same grant reach used on detail reads into a database predicate (§8.4). */
export function conversationVisibility(
  principal: Principal,
  permission: Permission = 'conversation:read',
): Prisma.ConversationWhereInput {
  const grants = principal.memberships.filter(
    (grant) =>
      grant.organizationId === principal.organizationId &&
      ROLE_PERMISSIONS[grant.role].includes(permission),
  )
  return {
    organizationId: principal.organizationId,
    OR: [
      ...grants.map((grant) => ({
        ...(grant.workspaceId ? { workspaceId: grant.workspaceId } : {}),
        ...(grant.queueId ? { queueId: grant.queueId } : {}),
      })),
      ...(grants.length ? [{ assigneeId: principal.userId }] : []),
    ],
  }
}
