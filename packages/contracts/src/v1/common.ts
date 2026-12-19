import { z } from 'zod'
import { isoDateTime, moneySchema } from '../common/primitives.js'

/**
 * Shared response fragments.
 *
 * Timestamps are always ISO-8601 with an offset, never epoch integers: a
 * support agent reads these in a trace, and `1757412000` is not readable.
 */
export const timestamps = z.object({
  createdAt: isoDateTime,
  updatedAt: isoDateTime,
})

/**
 * The tenant a request is scoped to.
 *
 * PHASE 1 ONLY: supplied as a header. Phase 2 derives it from the session or
 * API key and this schema becomes an internal type — the header is a
 * development affordance, not an authorization mechanism, and it is documented
 * as such so nobody mistakes it for one.
 */
export const workspaceHeader = z.object({
  'x-axon-workspace-id': z.string().describe('Workspace scope (Phase 1 stand-in for auth)'),
})

/** An action a caller may take on a resource, with the reason when they cannot. */
export const availableAction = z.object({
  action: z.string(),
  allowed: z.boolean(),
  rule: z.string().optional().describe('Stable invariant id when the action is blocked'),
  reason: z.string().optional(),
})

export { moneySchema }
