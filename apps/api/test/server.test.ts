import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createLogger } from '@axon/telemetry'
import type { PrismaClient } from '@axon/db'
import type { Redis } from 'ioredis'
import { buildServer } from '../src/server.js'
import { loadApiEnv } from '../src/env.js'

// Stubs, not mocks of the framework: the real Fastify app boots, only the
// dependencies at the edge are replaced.
const prismaStub = { $queryRaw: async () => [{ '?column?': 1 }] } as unknown as PrismaClient
const redisStub = { ping: async () => 'PONG' } as unknown as Redis

const env = loadApiEnv({
  NODE_ENV: 'test',
  DATABASE_URL: 'postgresql://localhost:5432/test',
  REDIS_URL: 'redis://localhost:6379',
  LOG_LEVEL: 'error',
  MASTER_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
  SESSION_SECRET: 'unit-test-session-secret-at-least-32ch',
})

describe('api server', () => {
  let app: Awaited<ReturnType<typeof buildServer>>

  beforeAll(async () => {
    app = await buildServer(
      { env, prisma: prismaStub, redis: redisStub },
      createLogger({ serviceName: 'test', level: 'error', pretty: false }),
    )
  })

  afterAll(async () => app?.close())

  it('reports liveness', async () => {
    const response = await app.inject({ method: 'GET', url: '/health/live' })
    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({ status: 'ok', service: 'api' })
  })

  it('reports readiness with dependency detail', async () => {
    const response = await app.inject({ method: 'GET', url: '/health/ready' })
    expect(response.statusCode).toBe(200)
    const body = response.json()
    expect(body.dependencies.map((d: { name: string }) => d.name)).toEqual(['postgres', 'redis'])
  })

  it('echoes an inbound request id so traces survive a service hop', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/health/live',
      headers: { 'x-request-id': 'req_UPSTREAM' },
    })
    expect(response.headers['x-request-id']).toBe('req_UPSTREAM')
  })

  it('mints a request id when the caller sends none', async () => {
    const response = await app.inject({ method: 'GET', url: '/health/live' })
    expect(String(response.headers['x-request-id'])).toMatch(/^req_/)
  })

  it('requires authentication on the tenant surface', async () => {
    // Phase 2 replaced the header stand-in with real sessions, so an
    // unauthenticated call is a 401 before routing even matters.
    const response = await app.inject({ method: 'GET', url: '/v1/orders' })
    expect(response.statusCode).toBe(401)
    expect(response.json().code).toBe('unauthenticated')
  })

  it('returns RFC 9457 problem+json on an unknown route', async () => {
    const response = await app.inject({ method: 'GET', url: '/v1/does-not-exist' })
    expect(response.statusCode).toBe(404)
    expect(response.headers['content-type']).toContain('application/problem+json')
    expect(response.json()).toMatchObject({
      code: 'not_found',
      status: 404,
      type: 'https://errors.axon.dev/not_found',
    })
    expect(response.json().requestId).toMatch(/^req_/)
  })

  it('exposes Prometheus metrics', async () => {
    const response = await app.inject({ method: 'GET', url: '/metrics' })
    expect(response.statusCode).toBe(200)
    expect(response.body).toContain('axon_http_request_duration_seconds')
  })
})
