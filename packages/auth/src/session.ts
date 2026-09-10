/**
 * Session lifecycle (docs/axon.md §8.6).
 *
 * Sessions and users are deliberately NOT row-level-security scoped: a session
 * is what establishes the tenant in the first place, so scoping it by tenant is
 * circular, and one human may hold memberships in several organizations. This
 * service therefore uses the unscoped client — the only place in the request
 * path that does, which is why it lives behind a narrow interface.
 *
 * Two expiries, not one:
 *   · `idleExpiresAt`     slides forward on activity, so an active user is not
 *                         logged out mid-task.
 *   · `absoluteExpiresAt` never moves, so a stolen token cannot be kept alive
 *                         indefinitely simply by using it.
 */
import { HOUR, MINUTE, UnauthenticatedError, newId, systemClock, type Clock } from '@axon/core'
import { generateSessionToken, hashToken } from '@axon/crypto'
import { withUserScope, type PrismaClient } from '@axon/db'
import type { Principal } from './relations.js'
import type { Role } from './roles.js'
import { isPrivilegedRole } from './roles.js'

export const SESSION_IDLE_MS = 8 * HOUR
export const SESSION_ABSOLUTE_MS = 7 * 24 * HOUR
/** How recently a privileged action requires re-authentication. */
export const REAUTH_WINDOW_MS = 15 * MINUTE

export interface AuthenticatedSession {
  sessionId: string
  userId: string
  organizationId: string
  principal: Principal
  /** MFA satisfied. False means the session may only complete the challenge. */
  mfaVerified: boolean
  /** Whether any role in scope requires MFA before acting. */
  mfaRequired: boolean
  reauthedAt: Date | null
}

export interface CreateSessionInput {
  userId: string
  organizationId: string
  ipAddress?: string | null
  userAgent?: string | null
  /** Set when the login itself satisfied MFA (or MFA is not required). */
  mfaVerified?: boolean
}

export class SessionService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly clock: Clock = systemClock,
  ) {}

  async create(input: CreateSessionInput): Promise<{ token: string; sessionId: string }> {
    const token = generateSessionToken()
    const now = this.clock.now()

    const session = await this.prisma.session.create({
      data: {
        id: newId('usr'),
        userId: input.userId,
        organizationId: input.organizationId,
        tokenHash: token.hash,
        ipAddress: input.ipAddress ?? null,
        userAgent: input.userAgent ?? null,
        mfaVerifiedAt: input.mfaVerified ? now : null,
        idleExpiresAt: new Date(now.getTime() + SESSION_IDLE_MS),
        absoluteExpiresAt: new Date(now.getTime() + SESSION_ABSOLUTE_MS),
        lastSeenAt: now,
      },
    })

    // The raw token leaves this method once and is never stored.
    return { token: token.plaintext, sessionId: session.id }
  }

  /**
   * Validates a token and loads the principal.
   *
   * Every failure returns the same generic error. Distinguishing "no such
   * session" from "expired" from "revoked" tells an attacker holding a stolen
   * token which of those it is, and there is nothing a legitimate client does
   * differently in each case.
   */
  async validate(token: string): Promise<AuthenticatedSession> {
    const session = await this.prisma.session.findUnique({
      where: { tokenHash: hashToken(token) },
      include: { user: true },
    })

    if (!session) throw new UnauthenticatedError('Session is not valid.')

    const now = this.clock.now()
    const invalid =
      session.revokedAt !== null ||
      session.idleExpiresAt <= now ||
      session.absoluteExpiresAt <= now ||
      session.user.status !== 'ACTIVE' ||
      session.organizationId === null

    if (invalid) throw new UnauthenticatedError('Session is not valid.')

    // Self-scope: the session names the user, and a user may always read their
    // own memberships. The tenant scope is what these memberships establish, so
    // it cannot be a precondition for reading them.
    const memberships = await withUserScope(this.prisma, session.userId, (db) =>
      db.membership.findMany({
        where: {
          userId: session.userId,
          organizationId: session.organizationId!,
          acceptedAt: { not: null },
        },
      }),
    )

    // A user whose memberships were all revoked keeps a valid token but has no
    // authority. Failing here rather than returning an empty principal makes
    // that an authentication failure instead of a confusing cascade of 403s.
    if (memberships.length === 0) {
      throw new UnauthenticatedError('Session is not valid.')
    }

    // Slide the idle window. Written only when it has moved meaningfully, so a
    // burst of requests does not become a burst of writes.
    const nextIdle = new Date(now.getTime() + SESSION_IDLE_MS)
    if (nextIdle.getTime() - session.idleExpiresAt.getTime() > MINUTE) {
      await this.prisma.session.update({
        where: { id: session.id },
        data: { idleExpiresAt: nextIdle, lastSeenAt: now },
      })
    }

    const roles = memberships.map((membership) => membership.role as Role)

    return {
      sessionId: session.id,
      userId: session.userId,
      organizationId: session.organizationId!,
      mfaVerified: session.mfaVerifiedAt !== null,
      mfaRequired: roles.some(isPrivilegedRole) && session.user.totpEnrolledAt !== null,
      reauthedAt: session.reauthedAt,
      principal: {
        userId: session.userId,
        organizationId: session.organizationId!,
        memberships: memberships.map((membership) => ({
          role: membership.role as Role,
          organizationId: membership.organizationId,
          workspaceId: membership.workspaceId,
          queueId: membership.queueId,
          approvalCapMinor: membership.approvalCapMinor,
          piiAccess: membership.piiAccess,
        })),
      },
    }
  }

  async markMfaVerified(sessionId: string): Promise<void> {
    const now = this.clock.now()
    await this.prisma.session.update({
      where: { id: sessionId },
      // MFA also counts as a re-authentication; requiring both back to back
      // would be friction with no additional assurance.
      data: { mfaVerifiedAt: now, reauthedAt: now },
    })
  }

  async markReauthed(sessionId: string): Promise<void> {
    await this.prisma.session.update({
      where: { id: sessionId },
      data: { reauthedAt: this.clock.now() },
    })
  }

  /** Whether a privileged action may proceed without re-authenticating (§8.6). */
  isReauthFresh(session: AuthenticatedSession): boolean {
    if (!session.reauthedAt) return false
    return this.clock.epochMs() - session.reauthedAt.getTime() < REAUTH_WINDOW_MS
  }

  async revoke(sessionId: string, reason: string): Promise<void> {
    await this.prisma.session.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: { revokedAt: this.clock.now(), revokedReason: reason },
    })
  }

  /**
   * Revokes every session for a user.
   *
   * Called on password change, on deactivation, and on SCIM deprovision — the
   * spec requires sessions to die within 60 seconds of the last (§8.6), which
   * is only possible if revocation is checked on every request rather than
   * baked into a token's expiry.
   */
  async revokeAllForUser(
    userId: string,
    reason: string,
    exceptSessionId?: string,
  ): Promise<number> {
    const result = await this.prisma.session.updateMany({
      where: {
        userId,
        revokedAt: null,
        ...(exceptSessionId ? { id: { not: exceptSessionId } } : {}),
      },
      data: { revokedAt: this.clock.now(), revokedReason: reason },
    })
    return result.count
  }

  /** The device list a user can review and revoke from (§8.6). */
  async listActiveSessions(userId: string) {
    const now = this.clock.now()
    return this.prisma.session.findMany({
      where: {
        userId,
        revokedAt: null,
        idleExpiresAt: { gt: now },
        absoluteExpiresAt: { gt: now },
      },
      orderBy: { lastSeenAt: 'desc' },
      select: {
        id: true,
        ipAddress: true,
        userAgent: true,
        lastSeenAt: true,
        createdAt: true,
        organizationId: true,
      },
    })
  }
}
