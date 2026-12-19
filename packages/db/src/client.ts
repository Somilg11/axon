/**
 * Prisma client construction.
 *
 * Two things happen here that do not happen in a default Prisma setup:
 *  1. A single client per process, reused across hot reloads in development.
 *     Every `new PrismaClient()` opens its own pool; a few reloads and Postgres
 *     starts refusing connections.
 *  2. Query logging is routed through the AXON logger, which redacts at the
 *     emitter — Prisma's own logger would print parameters verbatim (§13.2).
 */
import { PrismaClient } from '@prisma/client'
import { rootLogger, type Logger } from '@axon/telemetry'

export type { PrismaClient } from '@prisma/client'
export * from '@prisma/client'

export interface CreatePrismaOptions {
  databaseUrl: string
  logger?: Logger
  logQueries?: boolean
}

declare global {
  var __axonPrisma: PrismaClient | undefined
}

export function createPrismaClient(options: CreatePrismaOptions): PrismaClient {
  const logger = (options.logger ?? rootLogger).child({ component: 'prisma' })

  const client = new PrismaClient({
    datasources: { db: { url: options.databaseUrl } },
    log: options.logQueries
      ? [
          { emit: 'event', level: 'query' },
          { emit: 'event', level: 'warn' },
          { emit: 'event', level: 'error' },
        ]
      : [
          { emit: 'event', level: 'warn' },
          { emit: 'event', level: 'error' },
        ],
  })

  if (options.logQueries) {
    // Params are deliberately NOT logged — they carry customer PII.
    client.$on('query' as never, (event: { query: string; duration: number }) => {
      logger.debug({ query: event.query, durationMs: event.duration }, 'prisma query')
    })
  }
  client.$on('warn' as never, (event: { message: string }) => logger.warn(event.message))
  client.$on('error' as never, (event: { message: string }) => logger.error(event.message))

  return client
}

/** Development-safe singleton. In production the module graph loads once anyway. */
export function getPrismaClient(options: CreatePrismaOptions): PrismaClient {
  if (process.env.NODE_ENV === 'production') return createPrismaClient(options)
  globalThis.__axonPrisma ??= createPrismaClient(options)
  return globalThis.__axonPrisma
}
