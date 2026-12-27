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
import type { ModelPort } from '@axon/agents'
import type { KnowledgeModels } from '@axon/knowledge'
import { KnowledgeService } from '@axon/services'
import { buildOpenApiDocument } from '@axon/contracts'
import type { Logger } from '@axon/telemetry'
import { systemClock, type Clock } from '@axon/core'
import { MasterKey } from '@axon/crypto'
import { SessionService } from '@axon/auth'
import { type ApiEnv, corsOrigins } from './env.js'
import authentication from './plugins/authentication.js'
import authorization from './plugins/authorization.js'
import errorHandler from './plugins/error-handler.js'
import idempotency from './plugins/idempotency.js'
import observability from './plugins/observability.js'
import requestContext from './plugins/request-context.js'
import { healthRoutes } from './routes/health.js'
import { metricsRoutes } from './routes/metrics.js'
import { v1Routes } from './routes/v1/index.js'
import {
  AuthService,
  ConversationService,
  CustomerService,
  OrderService,
  OrganizationService,
  PaymentService,
  RefundService,
  createServiceContext,
} from './services/index.js'

export interface AxonServices {
  /** Test edge: production always uses @axon/llm. */
  agentModel?: ModelPort
  knowledgeModels?: KnowledgeModels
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
  /** Injected so tests can drive refund windows and SLA timers deterministically. */
  clock?: Clock
}

/**
 * Services are constructed once and shared. They hold no per-request state —
 * the tenant scope is passed in on every call rather than stored — so a single
 * instance is safe and avoids rebuilding five objects per request.
 */
export interface AxonServiceRegistry {
  customers: CustomerService
  orders: OrderService
  payments: PaymentService
  refunds: RefundService
  conversations: ConversationService
  knowledge: KnowledgeService
  /** Identity services use the UNSCOPED client — see their docblocks. */
  sessions: SessionService
  auth: AuthService
  organizations: OrganizationService
}

declare module 'fastify' {
  interface FastifyInstance {
    axon: AxonServices & { services: AxonServiceRegistry }
  }
}

/** Return type is inferred so the pino logger generic survives to callers. */
export async function buildServer(services: AxonServices, logger: Logger) {
  const app = Fastify({
    loggerInstance: logger,
    // The request id comes from our own plugin, so Fastify's generator is off.
    genReqId: () => '',
    // Request logging is ours (plugins/observability.ts) so that it carries the
    // route TEMPLATE rather than the raw URL and skips health probes; Fastify's
    // own per-request lines would duplicate it at higher cardinality.
    //
    // Deprecated in Fastify 5 in favour of a `logController` class, and removed
    // in 6. The replacement is not adopted yet because Fastify's type for that
    // option describes an instance while its runtime expects a constructor —
    // migrating today needs a cast that would silently break on the upgrade
    // that makes it mandatory. Revisit at Fastify 6.
    disableRequestLogging: true,
    trustProxy: services.env.TRUST_PROXY,
    bodyLimit: 1_048_576, // 1 MiB. Attachments go to object storage, not JSON.
    ajv: { customOptions: { removeAdditional: false, allErrors: true } },
  })

  const clock = services.clock ?? systemClock
  const serviceContext = createServiceContext(services.prisma, clock)
  const masterKey = MasterKey.fromBase64(services.env.MASTER_ENCRYPTION_KEY)
  const sessions = new SessionService(services.prisma, clock)

  app.decorate('axon', {
    ...services,
    services: {
      customers: new CustomerService(serviceContext),
      orders: new OrderService(serviceContext),
      payments: new PaymentService(serviceContext),
      refunds: new RefundService(serviceContext),
      conversations: new ConversationService(serviceContext),
      knowledge: new KnowledgeService(serviceContext, services.knowledgeModels),
      sessions,
      auth: new AuthService(services.prisma, sessions, clock),
      organizations: new OrganizationService(services.prisma, masterKey, clock),
    },
  })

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

  // Everything tenant-facing lives under /v1 (§21).
  await app.register(
    async (instance) => {
      // Order is load-bearing: authentication establishes the principal and the
      // tenant, authorization reads the principal, and idempotency keys its
      // records by organization — so each depends on the one before it.
      await instance.register(authentication)
      await instance.register(authorization)
      await instance.register(idempotency)

      instance.get('/', { config: { public: true } }, async () => ({
        service: 'axon-api',
        version: services.env.SERVICE_VERSION,
        openapi: '/v1/openapi.json',
      }))

      instance.get('/openapi.json', { config: { public: true } }, async () =>
        buildOpenApiDocument(),
      )

      await instance.register(v1Routes)
    },
    { prefix: '/v1' },
  )

  return app
}
