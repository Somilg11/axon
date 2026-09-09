import { z } from 'zod'
import { customerId, workspaceId } from '../common/primitives.js'
import { timestamps } from './common.js'

export const customer = z
  .object({
    id: customerId,
    workspaceId,
    externalRef: z.string().nullable(),
    name: z.string().nullable(),
    email: z.string().nullable().describe('Redacted unless the caller holds pii_access'),
    /** A hard-stop input, never a scoring nudge (§7.4). */
    vip: z.boolean(),
    attributes: z.record(z.unknown()),
  })
  .merge(timestamps)

export const createCustomer = z.object({
  externalRef: z.string().min(1).max(128).optional(),
  name: z.string().min(1).max(200).optional(),
  email: z.string().email().optional(),
  vip: z.boolean().default(false),
  attributes: z.record(z.unknown()).default({}),
})

export const listCustomersQuery = z.object({
  email: z.string().email().optional(),
  externalRef: z.string().optional(),
  vip: z.coerce.boolean().optional(),
})

export type Customer = z.infer<typeof customer>
