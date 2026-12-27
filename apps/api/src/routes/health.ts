/**
 * Liveness and readiness, deliberately different (see @axon/contracts).
 *
 *   /health/live  — the event loop is turning. Failure ⇒ restart me.
 *   /health/ready — dependencies are reachable. Failure ⇒ take me out of the
 *                   load balancer, but do NOT restart me. A Postgres blip that
 *                   restarts every pod turns a 20-second outage into a
 *                   ten-minute one.
 */
import type { FastifyPluginAsync } from 'fastify'
import { checkDatabaseHealth } from '@axon/db'
import type { DependencyHealth, HealthResponse } from '@axon/contracts'
import type { Redis } from 'ioredis'

async function checkRedis(redis: Redis, timeoutMs = 2_000): Promise<DependencyHealth> {
  const startedAt = Date.now()
  try {
    await Promise.race([
      redis.ping(),
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), timeoutMs)),
    ])
    return { name: 'redis', status: 'up', latencyMs: Date.now() - startedAt }
  } catch (error) {
    return {
      name: 'redis',
      status: 'down',
      latencyMs: Date.now() - startedAt,
      error: error instanceof Error ? error.message : 'unknown',
    }
  }
}

export const healthRoutes: FastifyPluginAsync = async (app) => {
  const startedAt = Date.now()
  const version = app.axon.env.SERVICE_VERSION

  const base = (dependencies: DependencyHealth[]): HealthResponse => ({
    status: dependencies.every((d) => d.status === 'up')
      ? 'ok'
      : dependencies.some((d) => d.status === 'down')
        ? 'down'
        : 'degraded',
    service: 'api',
    version,
    uptimeSeconds: Math.round((Date.now() - startedAt) / 1000),
    dependencies,
  })

  app.get('/health/live', async () => base([]))

  app.get('/health/ready', async (request, reply) => {
    const checks = await Promise.all([
      checkDatabaseHealth(app.axon.prisma),
      checkRedis(app.axon.redis),
    ])
    // Driver messages name hosts and databases. Log them; do not publish them.
    const dependencies = checks.map(({ error, ...dependency }) => {
      if (error) request.log.error({ dependency: dependency.name, error }, 'dependency down')
      return app.axon.env.NODE_ENV === 'production' || !error
        ? dependency
        : { ...dependency, error }
    })
    const body = base(dependencies)
    if (body.status === 'down') return reply.status(503).send(body)
    return body
  })
}
