import type { FastifyPluginAsync } from 'fastify'
import { z } from 'zod'
import { ForbiddenError, UnauthenticatedError } from '@axon/core'
import { MasterKey } from '@axon/crypto'
import { v1 } from '@axon/contracts'
import { registerWorkspace } from '../../services/signup-service.js'
import { signupEnabled } from '../../env.js'
import { parseBody } from './helpers.js'

const login = z.object({
  email: z.string().email(),
  password: z.string().min(1).max(1024),
  /** Required when the user belongs to more than one organization. */
  organizationId: z.string().optional(),
})

const mfa = z.object({ code: z.string().min(6).max(8) })

/** Per client address. The global limit is sized for a busy portal, not for password guessing. */
const LOGIN_LIMIT = { rateLimit: { max: 20, timeWindow: '1 minute' } }
/** Tighter: a six-digit code is a small search space. */
const MFA_LIMIT = { rateLimit: { max: 5, timeWindow: '1 minute' } }

/**
 * Authentication endpoints.
 *
 * `/login` and `/mfa` are the only routes in `/v1` that are not fully
 * authenticated — `/mfa` runs on a session that exists but has not yet
 * satisfied its challenge, which is why it opts into `allowPendingMfa` rather
 * than being public.
 */
export const authRoutes: FastifyPluginAsync = async (app) => {
  const { auth: service, sessions } = app.axon.services

  app.post(
    '/auth/register',
    { config: { public: true, rateLimit: { max: 5, timeWindow: '1 minute' } } },
    async (request, reply) => {
      if (!signupEnabled(app.axon.env))
        throw new ForbiddenError('Signup is by invitation. Contact your Axon administrator.')
      const body = parseBody(v1.auth.registerAccount, request)
      const result = await registerWorkspace(
        app.axon.prisma,
        MasterKey.fromBase64(app.axon.env.MASTER_ENCRYPTION_KEY),
        body,
      )
      return reply.status(201).send(result)
    },
  )

  app.post('/auth/login', { config: { public: true, ...LOGIN_LIMIT } }, async (request, reply) => {
    const body = parseBody(login, request)
    const result = await service.login({
      email: body.email,
      password: body.password,
      ...(body.organizationId ? { organizationId: body.organizationId } : {}),
      ipAddress: request.ip,
      userAgent: request.headers['user-agent'] ?? null,
    })

    if (result.status === 'choose_organization') {
      // 300 Multiple Choices: the credentials were accepted, but the caller has
      // to say which tenant they mean before a session can be scoped to one.
      return reply.status(300).send(result)
    }

    return reply.status(200).send(result)
  })

  app.post('/auth/mfa', { config: { allowPendingMfa: true, ...MFA_LIMIT } }, async (request) => {
    const body = parseBody(mfa, request)
    const session = request.auth.session
    if (!session) throw new UnauthenticatedError('A session is required.')

    await service.verifyMfa(session.sessionId, session.userId, body.code)
    return { status: 'authenticated' }
  })

  app.post('/auth/logout', async (request, reply) => {
    const session = request.auth.session
    if (session) {
      await service.logout(session.sessionId, session.organizationId, session.userId)
    }
    return reply.status(204).send()
  })

  app.get('/auth/profile', async (request, reply) => {
    if (request.auth.actorType !== 'USER') throw new ForbiddenError('A signed-in user is required.')
    const user = await app.axon.prisma.user.findUnique({
      where: { id: request.auth.principal.userId },
      select: { id: true, name: true, email: true },
    })
    if (!user) throw new UnauthenticatedError('Sign in again.')
    reply.header('cache-control', 'no-store')
    return v1.auth.profile.parse(user)
  })

  /** Who am I, and what may I do — the shape the portal shell needs on boot. */
  app.get('/auth/me', async (request) => {
    const { principal, actorType } = request.auth
    return {
      userId: principal.userId,
      organizationId: principal.organizationId,
      actorType,
      memberships: principal.memberships.map((grant: (typeof principal.memberships)[number]) => ({
        role: grant.role,
        workspaceId: grant.workspaceId ?? null,
        queueId: grant.queueId ?? null,
        approvalCapMinor: grant.approvalCapMinor ?? null,
        piiAccess: Boolean(grant.piiAccess),
      })),
      mfaVerified: request.auth.session?.mfaVerified ?? true,
    }
  })

  /** The device list, so a user can see and end their own sessions (§8.6). */
  app.get('/auth/sessions', async (request) => {
    const devices = await sessions.listActiveSessions(request.auth.principal.userId)
    return {
      data: devices.map((device: (typeof devices)[number]) => ({
        ...device,
        current: device.id === request.auth.session?.sessionId,
      })),
    }
  })

  app.delete('/auth/sessions/:id', async (request, reply) => {
    const { id } = z.object({ id: z.string() }).parse(request.params)

    // Scoped to the caller's own sessions: revoking by id alone would let any
    // authenticated user end anyone else's session.
    const owned = await sessions.listActiveSessions(request.auth.principal.userId)
    if (!owned.some((device: (typeof owned)[number]) => device.id === id)) {
      return reply.status(404).send()
    }

    await sessions.revoke(id, 'user_revoked_device')
    return reply.status(204).send()
  })
}
