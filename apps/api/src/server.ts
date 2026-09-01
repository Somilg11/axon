/**
 * Fastify application assembly.
 *
 * Built as a function returning an app so tests can boot a real server with
 * injected dependencies (`app.inject()`), without a running port and without
 * mocking the framework.
 *
 * Plugin ORDER is load-bearing:
 *   request-context → error-handler → security → observability → routes
 * Context first so every subsequent log line carries the request id; the error
 * handler before anything that can throw.
 */
import cors from '@fastify/cors'
import helmet from '@fastify/helmet'
import rateLimit from '@fastify/rate-limit'
import sensible from '@fastify/sensible'
import underPressure from '@fastify/under-pressure'
import Fastify from 'fastify'
import type { Redis } from 'ioredis'
import type { PrismaClient } from '@axon/db'
import type { Logger } from '@axon/telemetry'
import { type ApiEnv, corsOrigins } from './env.js'
import errorHandler from './plugins/error-handler.js'
import observability from './plugins/observability.js'
import requestContext from './plugins/request-context.js'
import { healthRoutes } from './routes/health.js'
import { metricsRoutes } from './routes/metrics.js'

export interface AxonServices {
  env: ApiEnv
  prisma: PrismaClient
  redis: Redis
  /**
   * Backing store for rate limiting. Supply the shared Redis in any deployment
   * with more than one instance — an in-process store silently multiplies every
   * tenant's quota by the replica count. Omitted, the limiter falls back to an
   * in-memory store, which is correct for a single dev process and for tests.
   */
  rateLimitRedis?: Redis
}

declare module 'fastify' {
  interface FastifyInstance {
    axon: AxonServices
  }
}

/** Return type is inferred so the pino logger generic survives to callers. */
export async function buildServer(services: AxonServices, logger: Logger) {
  const app = Fastify({
    loggerInstance: logger,
    // The request id comes from our own plugin, so Fastify's generator is off.
    genReqId: () => '',
    // Deprecated in Fastify 5, removed in 6 — migrate to `logController` at the
    // upgrade. Request logging is ours (plugins/observability.ts) so it carries
    // the route template and skips health probes.
    disableRequestLogging: true,
    trustProxy: true,
    bodyLimit: 1_048_576, // 1 MiB. Attachments go to object storage, not JSON.
    ajv: { customOptions: { removeAdditional: false, allErrors: true } },
  })

  app.decorate('axon', services)

  await app.register(requestContext)
  await app.register(errorHandler)
  await app.register(sensible)
  await app.register(helmet, { contentSecurityPolicy: false })
  await app.register(cors, {
    origin: corsOrigins(services.env),
    credentials: true,
    exposedHeaders: ['x-request-id', 'RateLimit-Limit', 'RateLimit-Remaining', 'RateLimit-Reset'],
  })
  await app.register(rateLimit, {
    max: services.env.RATE_LIMIT_MAX,
    timeWindow: services.env.RATE_LIMIT_WINDOW_MS,
    ...(services.rateLimitRedis ? { redis: services.rateLimitRedis } : {}),
    keyGenerator: (request) => request.ip,
    // Probes and scrapes must never be throttled; that is how you lose a pod
    // during exactly the incident you need it for.
    allowList: (request) => request.url.startsWith('/health') || request.url === '/metrics',
  })
  await app.register(underPressure, {
    maxEventLoopDelay: 1_000,
    maxHeapUsedBytes: 1_500_000_000,
    // Load shedding: a saturated instance returns 503 fast so the caller can
    // retry elsewhere, rather than queueing requests it will never finish.
    message: 'Service under pressure',
    retryAfter: 5,
    exposeStatusRoute: false,
  })
  await app.register(observability)

  await app.register(healthRoutes)
  await app.register(metricsRoutes)

  // Everything tenant-facing lives under /v1 (§21). Phase 1 fills this in.
  await app.register(
    async (instance) => {
      instance.get('/', async () => ({
        service: 'axon-api',
        version: services.env.SERVICE_VERSION,
        docs: '/v1/openapi.json',
      }))
    },
    { prefix: '/v1' },
  )

  return app
}
