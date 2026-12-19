/**
 * Shared primitives. Every route composes these — one definition of what an
 * id, a page, or an error looks like, so the OpenAPI spec and the SDK cannot
 * drift from the runtime validator.
 */
import { z } from 'zod'
import { ID_PREFIX, type IdPrefix } from '@axon/core'

const ID_REGEX = /^[a-z]{2,4}_[0-9A-HJKMNP-TV-Z]{26}$/

/** A prefixed id, validated for BOTH shape and prefix — `run_…` never lands in a payment field. */
export const prefixedId = (prefix: IdPrefix, description?: string) =>
  z
    .string()
    .regex(ID_REGEX, 'must be a valid AXON identifier')
    .refine((v) => v.startsWith(`${prefix}_`), `must be a ${prefix}_ identifier`)
    .describe(description ?? `${prefix} identifier`)

export const organizationId = prefixedId(ID_PREFIX.organization)
export const workspaceId = prefixedId(ID_PREFIX.workspace)
export const conversationId = prefixedId(ID_PREFIX.conversation)
export const customerId = prefixedId(ID_PREFIX.customer)
export const orderId = prefixedId(ID_PREFIX.order)
export const paymentId = prefixedId(ID_PREFIX.payment)
export const runId = prefixedId(ID_PREFIX.run)

export const isoDateTime = z.string().datetime({ offset: true })

export const currencyCode = z.enum(['INR', 'USD', 'EUR', 'GBP'])

/** Money on the wire is always integer minor units plus a currency. Never a float. */
export const moneySchema = z
  .object({
    amount: z.number().int().describe('Integer minor units (paise for INR)'),
    currency: currencyCode,
  })
  .describe('Monetary amount in minor units')

/** Cursor pagination only. Offset pagination breaks under concurrent writes (§21). */
export const cursorPaginationQuery = z.object({
  cursor: z.string().optional().describe('Opaque cursor from a previous page'),
  limit: z.coerce.number().int().min(1).max(100).default(25),
})

export const pageInfo = z.object({
  nextCursor: z.string().nullable(),
  hasMore: z.boolean(),
})

export const paginated = <T extends z.ZodTypeAny>(item: T) =>
  z.object({ data: z.array(item), pageInfo })

/** RFC 9457 problem+json — the ONE error shape every AXON surface returns. */
export const problemDetails = z.object({
  type: z.string().url().describe('Stable URI identifying the error class'),
  title: z.string(),
  status: z.number().int(),
  code: z.string().describe('Stable machine-readable code; switch on this, not on status'),
  detail: z.string(),
  requestId: z.string().optional(),
  errors: z.unknown().optional(),
})

export type ProblemDetails = z.infer<typeof problemDetails>
export type Money = z.infer<typeof moneySchema>
