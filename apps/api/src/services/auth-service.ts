/**
 * Login, MFA, and logout.
 *
 * Uses the unscoped Prisma client deliberately: users and sessions are not
 * row-level-security scoped, because a session is what establishes the tenant
 * in the first place and one human may belong to several organizations.
 */
import { UnauthenticatedError, ValidationError, systemClock, type Clock } from '@axon/core'
import { hashPassword, needsRehash, verifyPassword, verifyTotp } from '@axon/crypto'
import { appendAudit, withUserScope, type PrismaClient } from '@axon/db'
import { type SessionService, isPrivilegedRole, type Role } from '@axon/auth'

export interface LoginInput {
  email: string
  password: string
  organizationId?: string
  ipAddress?: string | null
  userAgent?: string | null
}

export type LoginResult =
  | { status: 'authenticated'; token: string; sessionId: string; organizationId: string }
  | { status: 'mfa_required'; token: string; sessionId: string; organizationId: string }
  | { status: 'choose_organization'; organizations: Array<{ id: string; name: string }> }

export class AuthService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly sessions: SessionService,
    private readonly clock: Clock = systemClock,
  ) {}

  async login(input: LoginInput): Promise<LoginResult> {
    // `users` is not tenant-scoped, so this read needs no scope. The column is
    // citext, so case is handled by the database rather than by every caller
    // remembering to normalise.
    const account = await this.prisma.user.findUnique({
      where: { email: input.email.trim() },
    })

    // One generic failure for every reason — unknown email, wrong password,
    // suspended account. Anything more specific is an account-enumeration
    // oracle, and no legitimate client behaves differently between them.
    const passwordOk = account?.passwordHash
      ? await verifyPassword(account.passwordHash, input.password)
      : // Constant work even when the user does not exist, so response timing
        // does not reveal which emails are registered.
        await verifyPassword('$argon2id$v=19$m=19456,t=2,p=1$c2FsdHNhbHQ$aaaa', input.password)

    if (!account || !passwordOk || account.status !== 'ACTIVE') {
      throw new UnauthenticatedError('Invalid credentials.')
    }

    // Only now, with the password verified, do we look at what this person may
    // reach — under self-scope, which is strictly narrower than a tenant scope.
    const user = {
      ...account,
      memberships: await withUserScope(this.prisma, account.id, (db) =>
        db.membership.findMany({
          where: { userId: account.id, acceptedAt: { not: null } },
          include: { organization: { select: { id: true, name: true, status: true } } },
        }),
      ),
    }

    // Cost parameters rise over time; a hash made under weaker settings is
    // upgraded transparently on the next successful login.
    if (needsRehash(user.passwordHash!)) {
      await this.prisma.user.update({
        where: { id: user.id },
        data: { passwordHash: await hashPassword(input.password) },
      })
    }

    const active = user.memberships.filter(
      (membership) => membership.organization.status !== 'DELETION_REQUESTED',
    )
    if (active.length === 0) throw new UnauthenticatedError('Invalid credentials.')

    const organizationId =
      input.organizationId ?? (active.length === 1 ? active[0]!.organizationId : undefined)

    if (!organizationId) {
      // Which organizations a *verified* user belongs to is not an enumeration
      // risk: the password already checked out.
      const unique = new Map(active.map((m) => [m.organizationId, m.organization.name]))
      return {
        status: 'choose_organization',
        organizations: [...unique].map(([id, name]) => ({ id, name })),
      }
    }

    const scoped = active.filter((membership) => membership.organizationId === organizationId)
    if (scoped.length === 0) throw new UnauthenticatedError('Invalid credentials.')

    const requiresMfa =
      scoped.some((membership) => isPrivilegedRole(membership.role as Role)) &&
      user.totpEnrolledAt !== null

    const session = await this.sessions.create({
      userId: user.id,
      organizationId,
      ipAddress: input.ipAddress ?? null,
      userAgent: input.userAgent ?? null,
      mfaVerified: !requiresMfa,
    })

    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: this.clock.now() },
    })

    await this.audit(
      organizationId,
      user.id,
      requiresMfa ? 'auth.login_pending_mfa' : 'auth.login',
      {
        sessionId: session.sessionId,
        ipAddress: input.ipAddress,
      },
    )

    return {
      status: requiresMfa ? 'mfa_required' : 'authenticated',
      token: session.token,
      sessionId: session.sessionId,
      organizationId,
    }
  }

  /**
   * Completes the MFA challenge.
   *
   * The accepted time step is persisted so the same code cannot be presented
   * twice — TOTP alone does not prevent replay inside its own window.
   */
  async verifyMfa(sessionId: string, userId: string, code: string): Promise<void> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { totpSecretEncrypted: true, totpLastCounter: true },
    })

    if (!user?.totpSecretEncrypted) {
      throw new ValidationError('No authenticator is enrolled for this account.')
    }

    const result = verifyTotp(user.totpSecretEncrypted, code, {
      ...(user.totpLastCounter === null ? {} : { lastUsedCounter: user.totpLastCounter }),
      now: this.clock.epochMs(),
    })

    if (!result.valid) throw new UnauthenticatedError('Invalid authentication code.')

    await this.prisma.user.update({
      where: { id: userId },
      data: { totpLastCounter: result.counter ?? null },
    })
    await this.sessions.markMfaVerified(sessionId)
  }

  async logout(sessionId: string, organizationId: string, userId: string): Promise<void> {
    await this.sessions.revoke(sessionId, 'user_logout')
    await this.audit(organizationId, userId, 'auth.logout', { sessionId })
  }

  private async audit(
    organizationId: string,
    userId: string,
    action: string,
    after: Record<string, unknown>,
  ): Promise<void> {
    // Authentication events are written outside the request's tenant
    // transaction — a login has no tenant transaction yet — so they get their
    // own, and the advisory lock in appendAudit keeps the chain intact.
    await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.organization_id', ${organizationId}, true)`
      await appendAudit(tx, {
        organizationId,
        actorType: 'USER',
        actorId: userId,
        action,
        targetType: 'session',
        targetId: String(after.sessionId ?? ''),
        after,
      })
    })
  }
}
