import type { PrismaClient, TenantScope } from '@axon/db'
import { systemClock, type Clock } from '@axon/core'

/**
 * What every service needs and nothing more.
 *
 * The clock is injected rather than read from `Date.now()` so refund windows,
 * SLA timers, and stall detection are testable without sleeping — the same
 * reasoning as `@axon/core/time`.
 */
export interface ServiceContext {
  prisma: PrismaClient
  clock: Clock
}

export function createServiceContext(
  prisma: PrismaClient,
  clock: Clock = systemClock,
): ServiceContext {
  return { prisma, clock }
}

export type { TenantScope }
