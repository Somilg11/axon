import type { v1 } from '@axon/contracts'
import { ConflictError, newId, HOUR } from '@axon/core'
import { type MasterKey, generateSessionToken, hashPassword } from '@axon/crypto'
import { appendAudit, withTenant, type PrismaClient } from '@axon/db'
import { SESSION_ABSOLUTE_MS, SESSION_IDLE_MS } from '@axon/auth'

/** Public registration creates a new isolated tenant. It can never join or grant access to an existing tenant. */
export async function registerWorkspace(
  prisma: PrismaClient,
  masterKey: MasterKey,
  input: v1.auth.RegisterAccount,
) {
  const passwordHash = await hashPassword(input.password)
  const organizationId = newId('org')
  const userId = newId('usr')
  const token = generateSessionToken()
  const dataKey = masterKey.generateDataKey()
  const now = new Date()
  try {
    return await withTenant(prisma, { organizationId }, async (db) => {
      await db.user.create({
        data: { id: userId, email: input.email, name: input.name, passwordHash, status: 'ACTIVE' },
      })
      await db.organization.create({
        data: {
          id: organizationId,
          name: input.organizationName,
          country: input.dataRegion === 'IN' ? 'IN' : input.dataRegion === 'US' ? 'US' : 'EU',
          status: 'ACTIVE',
          dataRegion: input.dataRegion,
          autonomyCeiling: 0,
        },
      })
      await db.tenantEncryptionKey.create({
        data: {
          organizationId,
          wrappedKey: dataKey.wrapped.ciphertext,
          masterKeyId: dataKey.wrapped.masterKeyId,
        },
      })
      for (const [name, environment] of [
        ['production', 'PRODUCTION'],
        ['sandbox', 'SANDBOX'],
      ] as const) {
        await db.workspace.create({ data: { id: newId('ws'), organizationId, name, environment } })
      }
      await db.membership.create({
        data: {
          id: newId('usr'),
          organizationId,
          userId,
          role: 'ORG_OWNER',
          piiAccess: true,
          acceptedAt: now,
        },
      })
      const session = await db.session.create({
        data: {
          id: newId('usr'),
          userId,
          organizationId,
          tokenHash: token.hash,
          mfaVerifiedAt: now,
          idleExpiresAt: new Date(now.getTime() + SESSION_IDLE_MS),
          absoluteExpiresAt: new Date(now.getTime() + SESSION_ABSOLUTE_MS),
          lastSeenAt: now,
          reauthedAt: new Date(now.getTime() - HOUR),
        },
      })
      await appendAudit(db, {
        organizationId,
        actorType: 'USER',
        actorId: userId,
        action: 'auth.registered',
        targetType: 'organization',
        targetId: organizationId,
        after: { dataRegion: input.dataRegion, autonomyLevel: 0 },
      })
      return {
        status: 'authenticated' as const,
        token: token.plaintext,
        sessionId: session.id,
        organizationId,
      }
    })
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'P2002')
      throw new ConflictError(
        'An account could not be created with these details. Try signing in instead.',
      )
    throw error
  }
}
