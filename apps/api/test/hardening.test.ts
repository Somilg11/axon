import { afterEach, describe, expect, it } from 'vitest'
import { createLogger } from '@axon/telemetry'
import type { PrismaClient } from '@axon/db'
import type { Redis } from 'ioredis'
import { buildServer } from '../src/server.js'
import { loadApiEnv } from '../src/env.js'

const secure = {
  NODE_ENV: 'production',
  DATABASE_URL: 'postgresql://axon_app:a-rotated-password@db:5432/axon',
  REDIS_URL: 'redis://redis:6379',
  LOG_LEVEL: 'fatal',
  MASTER_ENCRYPTION_KEY: Buffer.alloc(32, 9).toString('base64'),
  SESSION_SECRET: 'a-real-session-secret-of-enough-length',
}

let app: Awaited<ReturnType<typeof buildServer>> | undefined
afterEach(async () => {
  await app?.close()
  app = undefined
})

async function boot(extra: Record<string, string> = {}, databaseError?: string) {
  const prisma = {
    $queryRaw: async () => {
      if (databaseError) throw new Error(databaseError)
      return [1]
    },
    user: { findUnique: async () => null },
  } as unknown as PrismaClient
  app = await buildServer(
    {
      env: loadApiEnv({ ...secure, ...extra }),
      prisma,
      redis: { ping: async () => 'PONG' } as unknown as Redis,
    },
    createLogger({ serviceName: 'test', level: 'fatal', pretty: false }),
  )
  return app
}

describe('production configuration', () => {
  it.each([
    ['MASTER_ENCRYPTION_KEY', 'ZGV2LW9ubHktbWFzdGVyLWtleS0zMi1ieXRlcy1YWFg='],
    ['SESSION_SECRET', 'dev-only-session-secret-change-me-32ch'],
    ['DATABASE_URL', 'postgresql://axon_app:axon_app@db:5432/axon'],
  ])('refuses the published development %s', (name, value) => {
    expect(() => loadApiEnv({ ...secure, [name]: value })).toThrow(name)
    expect(() => loadApiEnv({ ...secure, [name]: value, NODE_ENV: 'development' })).not.toThrow()
  })
})

describe('production surface', () => {
  const register = { method: 'POST', url: '/v1/auth/register', payload: {} } as const

  it('closes signup unless it is explicitly enabled', async () => {
    expect((await (await boot()).inject(register)).statusCode).toBe(403)
    await app!.close()
    // Open: the empty body now reaches validation.
    const open = await boot({ AXON_SIGNUP_ENABLED: 'true' })
    expect((await open.inject(register)).statusCode).toBe(400)
  })

  it('hides metrics without the token', async () => {
    const token = 'metrics-token-at-least-24-chars'
    const get = (authorization?: string) =>
      app!.inject({ url: '/metrics', headers: authorization ? { authorization } : {} })
    await boot()
    expect((await get()).statusCode).toBe(404)
    await app!.close()
    await boot({ METRICS_TOKEN: token })
    expect((await get('Bearer wrong')).statusCode).toBe(404)
    expect((await get(`Bearer ${token}`)).statusCode).toBe(200)
  })

  it('does not publish driver errors from readiness', async () => {
    const response = await (await boot({}, 'cannot reach db.internal')).inject('/health/ready')
    expect(response.statusCode).toBe(503)
    expect(response.body).not.toContain('db.internal')
  })

  it('replaces an unsafe inbound request id', async () => {
    const response = await (
      await boot()
    ).inject({ url: '/health/live', headers: { 'x-request-id': 'x'.repeat(500) } })
    expect(response.headers['x-request-id']).toMatch(/^req_/)
  })

  it('throttles login per client and ignores forwarding headers from untrusted peers', async () => {
    const server = await boot()
    const login = (remoteAddress: string, forwarded: string) =>
      server.inject({
        method: 'POST',
        url: '/v1/auth/login',
        remoteAddress,
        headers: { 'x-forwarded-for': forwarded },
        payload: {},
      })
    for (let i = 0; i < 20; i++) await login('203.0.113.9', `198.51.100.${i}`)
    // An untrusted peer cannot rotate the header to escape its limit.
    expect((await login('203.0.113.9', '198.51.100.200')).statusCode).toBe(429)
    // The local proxy is trusted, so real clients behind it are counted separately.
    expect((await login('127.0.0.1', '198.51.100.201')).statusCode).toBe(400)
  })
})
