import { Redis } from 'ioredis'
import { createLogger, stopTracing } from '@axon/telemetry'
import { getPrismaClient } from '@axon/db'
import {
  ConversationService,
  CustomerService,
  KnowledgeService,
  OrderService,
  PaymentService,
  RefundService,
  createServiceContext,
} from '@axon/services'
import { ToolGateway, assertRegistryValid, createStandardRegistry } from '@axon/tools'
import { loadGatewayEnv } from './env.js'
import { buildGatewayServer } from './server.js'

const SHUTDOWN_GRACE_MS = 15_000

export async function runService(): Promise<void> {
  const env = loadGatewayEnv()
  const logger = createLogger({ serviceName: 'axon-mcp-gateway', level: env.LOG_LEVEL })

  const registry = createStandardRegistry()

  // Fail at BOOT, not at the first call. A registry with a write tool missing
  // its compensation is a process that must not accept traffic — discovering it
  // when an agent tries to refund someone is far too late.
  assertRegistryValid(registry)

  const prisma = getPrismaClient({
    databaseUrl: env.DATABASE_URL,
    logger,
    logQueries: env.NODE_ENV === 'development',
  })

  const redis = new Redis(env.REDIS_URL, {
    maxRetriesPerRequest: 3,
    enableOfflineQueue: false,
    lazyConnect: true,
  })
  await redis.connect()

  const serviceContext = createServiceContext(prisma)
  const gateway = new ToolGateway({
    registry,
    prisma,
    logger,
    services: {
      context: serviceContext,
      customers: new CustomerService(serviceContext),
      orders: new OrderService(serviceContext),
      payments: new PaymentService(serviceContext),
      refunds: new RefundService(serviceContext),
      conversations: new ConversationService(serviceContext),
      knowledge: new KnowledgeService(serviceContext),
    },
  })

  const app = await buildGatewayServer({ env, prisma, gateway }, logger)
  await app.listen({ port: env.MCP_GATEWAY_PORT, host: env.MCP_GATEWAY_HOST })

  const writes = registry.all().filter((tool) => tool.kind === 'write').length
  logger.info(
    { port: env.MCP_GATEWAY_PORT, tools: registry.size, writeTools: writes },
    'axon-mcp-gateway listening',
  )

  let shuttingDown = false
  const shutdown = async (signal: string) => {
    if (shuttingDown) return
    shuttingDown = true
    logger.info({ signal }, 'draining mcp-gateway')

    const forceExit = setTimeout(() => {
      logger.error('graceful shutdown timed out; forcing exit')
      process.exit(1)
    }, SHUTDOWN_GRACE_MS)
    forceExit.unref()

    await app.close()
    await Promise.allSettled([prisma.$disconnect(), redis.quit(), stopTracing()])
    logger.info('mcp-gateway stopped')
    process.exit(0)
  }

  process.on('SIGTERM', () => void shutdown('SIGTERM'))
  process.on('SIGINT', () => void shutdown('SIGINT'))
  process.on('unhandledRejection', (reason) => {
    logger.fatal({ err: reason }, 'unhandled rejection')
    void shutdown('unhandledRejection')
  })
}
