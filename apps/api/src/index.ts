/**
 * API entrypoint.
 *
 * Boot order matters: tracing must start before any instrumented library is
 * imported, so `startTracing` runs before Prisma or ioredis are constructed.
 *
 * Shutdown is graceful and BOUNDED: stop accepting connections, let in-flight
 * requests finish, close the pools — but if that takes longer than the grace
 * window, exit anyway. A process that hangs on shutdown gets SIGKILLed by the
 * orchestrator mid-write, which is strictly worse than a clean forced exit.
 */
// Side-effect import, deliberately first: it installs the OpenTelemetry
// instrumentation before any instrumented library is loaded below.
import './instrumentation.js'

import { Redis } from 'ioredis'
import { ConfigurationError } from '@axon/core'
import { LocalKnowledgeModels } from '@axon/knowledge'
import { createLogger, stopTracing } from '@axon/telemetry'
import { getPrismaClient } from '@axon/db'
import { loadApiEnv } from './env.js'
import { buildServer } from './server.js'

const SHUTDOWN_GRACE_MS = 15_000

async function main() {
  const env = loadApiEnv()
  const logger = createLogger({ serviceName: 'axon-api', level: env.LOG_LEVEL })

  // Without the retrieval models every bot question becomes a handoff while the
  // process looks healthy. That is a failed deployment, so fail it.
  if (!new LocalKnowledgeModels().ready()) {
    const message = 'Local knowledge models are missing; run models:prepare.'
    if (env.NODE_ENV === 'production') throw new ConfigurationError(message)
    logger.warn(message)
  }

  const prisma = getPrismaClient({
    databaseUrl: env.DATABASE_URL,
    logger,
    logQueries: env.NODE_ENV === 'development',
  })

  const redis = new Redis(env.REDIS_URL, {
    maxRetriesPerRequest: 3,
    // Fail fast at boot rather than queueing commands against a dead Redis.
    enableOfflineQueue: false,
    lazyConnect: true,
  })
  await redis.connect()

  // The limiter shares the connection deliberately: one pool, and the quota is
  // global across replicas rather than per-instance.
  const app = await buildServer({ env, prisma, redis, rateLimitRedis: redis }, logger)

  await app.listen({ port: env.API_PORT, host: env.API_HOST })
  logger.info({ port: env.API_PORT, env: env.NODE_ENV }, 'axon-api listening')

  let shuttingDown = false
  const shutdown = async (signal: string, exitCode = 0) => {
    if (shuttingDown) return
    shuttingDown = true
    logger.info({ signal }, 'shutting down')

    const forceExit = setTimeout(() => {
      logger.error('graceful shutdown timed out; forcing exit')
      process.exit(1)
    }, SHUTDOWN_GRACE_MS)
    forceExit.unref()

    try {
      await app.close()
      await Promise.allSettled([prisma.$disconnect(), redis.quit(), stopTracing()])
      logger.info('shutdown complete')
      process.exit(exitCode)
    } catch (error) {
      logger.error({ err: error }, 'error during shutdown')
      process.exit(1)
    }
  }

  process.on('SIGTERM', () => void shutdown('SIGTERM'))
  process.on('SIGINT', () => void shutdown('SIGINT'))

  // An unhandled rejection leaves the process in an unknown state. Log it with
  // full context, then let the supervisor restart a clean one.
  process.on('unhandledRejection', (reason) => {
    logger.fatal({ err: reason }, 'unhandled rejection')
    void shutdown('unhandledRejection', 1)
  })
  process.on('uncaughtException', (error) => {
    logger.fatal({ err: error }, 'uncaught exception')
    void shutdown('uncaughtException', 1)
  })
}

main().catch((error) => {
  console.error('Failed to start axon-api:', error)
  process.exit(1)
})
