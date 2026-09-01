import { Redis } from 'ioredis'
import { createLogger, stopTracing } from '@axon/telemetry'
import { getPrismaClient } from '@axon/db'
import { baseEnvSchema, databaseEnvSchema, loadEnv, redisEnvSchema } from '@axon/core'
import { z } from 'zod'

const envSchema = baseEnvSchema
  .merge(databaseEnvSchema)
  .merge(redisEnvSchema)
  .merge(z.object({ SERVICE_VERSION: z.string().default('0.0.0') }))

const SHUTDOWN_GRACE_MS = 30_000

export async function runService(): Promise<void> {
  const env = loadEnv(envSchema)


  const logger = createLogger({ serviceName: 'axon-orchestrator', level: env.LOG_LEVEL })
  const prisma = getPrismaClient({ databaseUrl: env.DATABASE_URL, logger })
  const redis = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null, lazyConnect: true })
  await redis.connect()

  logger.info({ version: env.SERVICE_VERSION }, 'axon-orchestrator started (Phase 0 skeleton)')

  let draining = false

  /**
   * Drain, do not abort. A worker asked to stop finishes the step it is on and
   * commits it, then exits — mid-write termination is what causes duplicate
   * side effects on restart (§3.3). The forced exit is the backstop for a step
   * that will not finish, and it is loud so the incident is visible.
   */
  const shutdown = async (signal: string) => {
    if (draining) return
    draining = true
    logger.info({ signal }, 'draining orchestrator')

    const forceExit = setTimeout(() => {
      logger.error('drain exceeded grace window; forcing exit — check for orphaned in-flight steps')
      process.exit(1)
    }, SHUTDOWN_GRACE_MS)
    forceExit.unref()

    await Promise.allSettled([prisma.$disconnect(), redis.quit(), stopTracing()])
    logger.info('orchestrator stopped')
    process.exit(0)
  }

  process.on('SIGTERM', () => void shutdown('SIGTERM'))
  process.on('SIGINT', () => void shutdown('SIGINT'))
  process.on('unhandledRejection', (reason) => {
    logger.fatal({ err: reason }, 'unhandled rejection')
    void shutdown('unhandledRejection')
  })
}
