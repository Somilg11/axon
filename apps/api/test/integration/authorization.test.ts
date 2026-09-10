import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { newId, newUserId } from '@axon/core'
import { createPrismaClient, withTenant, type PrismaClient } from '@axon/db'
import { MasterKey } from '@axon/crypto'
import { OrganizationService } from '../../src/services/organization-service.js'
import {
  createConversationRow,
  createHarness,
  createScenario,
  hasDatabase,
  idempotencyKey,
  ownerClient,
  type TestHarness,
} from './harness.js'

/**
 * Authorization as the API actually applies it.
 *
 * The unit matrix in `@axon/auth` proves the decision function agrees with the
 * declared table. These prove the decision is reached at all — that routes pass
 * the right resource, that the relation check sees the object's real queue, and
 * that a denial is a 403 rather than a silently empty result.
 */
describe.skipIf(!hasDatabase)('authorization over HTTP', () => {
  let harness: TestHarness

  beforeAll(async () => {
    harness = await createHarness([
      {
        key: 'owner',
        role: 'ORG_OWNER',
        workspaceId: null,
        piiAccess: true,
        approvalCapMinor: 100_000_000,
      },
      // A lead who can approve ₹100,000, and one who can approve ₹10,000. Same
      // role, different authority — the distinction roles alone cannot express.
      { key: 'lead', role: 'SUPPORT_LEAD', approvalCapMinor: 10_000_000, piiAccess: true },
      { key: 'juniorLead', role: 'SUPPORT_LEAD', approvalCapMinor: 1_000_000 },
      { key: 'analyst', role: 'ANALYST' },
      { key: 'finance', role: 'BILLING_MANAGER', workspaceId: null },
    ])
  })

  afterAll(async () => harness?.close())

  it('lets finance manage billing without reading a single ticket', async () => {
    // BILLING_MANAGER exists precisely so someone can run the wallet without
    // access to customer conversations (§8.2).
    const conversationId = await createConversationRow(harness)

    const denied = await harness.app.inject({
      method: 'GET',
      url: `/v1/conversations/${conversationId}`,
      headers: harness.as('finance'),
    })
    expect(denied.statusCode).toBe(403)
  })

  it('lets an analyst read but never write', async () => {
    const conversationId = await createConversationRow(harness)

    const read = await harness.app.inject({
      method: 'GET',
      url: `/v1/conversations/${conversationId}`,
      headers: harness.as('analyst'),
    })
    expect(read.statusCode).toBe(200)

    const write = await harness.app.inject({
      method: 'PATCH',
      url: `/v1/conversations/${conversationId}/status`,
      headers: harness.as('analyst'),
      payload: { status: 'RESOLVED' },
    })
    expect(write.statusCode).toBe(403)
  })

  it('confines a queue-scoped agent to their own queue', async () => {
    // Provisioned here rather than in the roster so the queue exists first.
    const scopedHarness = await createHarness([
      { key: 'owner', role: 'ORG_OWNER', workspaceId: null },
    ])
    try {
      const queue = await scopedHarness.prisma.queue.create({
        data: {
          id: newId('ws'),
          organizationId: scopedHarness.organizationId,
          workspaceId: scopedHarness.workspaceId,
          name: 'elsewhere',
        },
      })

      const user = await scopedHarness.prisma.user.create({
        data: {
          id: newUserId(),
          email: `queue.agent.${Date.now()}@test.local`,
          passwordHash: (await scopedHarness.prisma.user.findFirst({
            where: { id: scopedHarness.userIds.owner },
            select: { passwordHash: true },
          }))!.passwordHash,
          status: 'ACTIVE',
        },
      })

      await scopedHarness.prisma.membership.create({
        data: {
          id: newId('usr'),
          userId: user.id,
          organizationId: scopedHarness.organizationId,
          workspaceId: scopedHarness.workspaceId,
          queueId: scopedHarness.queueId,
          role: 'SUPPORT_AGENT',
          acceptedAt: new Date(),
        },
      })

      const token = await scopedHarness.login(user.email)
      const headers = {
        authorization: `Bearer ${token}`,
        'x-axon-workspace': scopedHarness.workspaceId,
      }

      const mine = await createConversationRow(scopedHarness, {
        queueId: scopedHarness.queueId,
      })
      const theirs = await createConversationRow(scopedHarness, { queueId: queue.id })

      const allowed = await scopedHarness.app.inject({
        method: 'GET',
        url: `/v1/conversations/${mine}`,
        headers,
      })
      expect(allowed.statusCode).toBe(200)

      const refused = await scopedHarness.app.inject({
        method: 'GET',
        url: `/v1/conversations/${theirs}`,
        headers,
      })
      expect(refused.statusCode).toBe(403)

      // Assignment extends reach: the same agent CAN work a ticket in the other
      // queue once it is assigned to them, without a membership change.
      await scopedHarness.prisma.conversation.update({
        where: { id: theirs },
        data: { assigneeId: user.id },
      })
      const assigned = await scopedHarness.app.inject({
        method: 'GET',
        url: `/v1/conversations/${theirs}`,
        headers,
      })
      expect(assigned.statusCode).toBe(200)
    } finally {
      await scopedHarness.close()
    }
  })

  describe('approval caps', () => {
    async function attemptRefund(memberKey: string, amountMinor: number) {
      const scenario = await createScenario(harness, {
        orderStatus: 'DELIVERED',
        deliveredDaysAgo: 3,
        amountMinor: 20_000_000,
        failedWebhook: false,
      })
      return harness.app.inject({
        method: 'POST',
        url: '/v1/refunds',
        headers: { ...harness.as(memberKey), 'idempotency-key': idempotencyKey() },
        payload: { paymentId: scenario.paymentId, amountMinor },
      })
    }

    it('allows a refund under the automatic cap without approval authority', async () => {
      // ₹2,500 — below the ₹5,000 automatic cap, so no approval is involved.
      const response = await attemptRefund('juniorLead', 250_000)
      expect(response.statusCode).toBe(201)
    })

    it('refuses an over-cap refund from a lead whose cap is too small', async () => {
      // §23.2: ₹85,000 against a ₹10,000 cap. The role permits refunds; the
      // NUMBER does not.
      const response = await attemptRefund('juniorLead', 8_500_000)
      expect(response.statusCode).toBe(403)
      expect(response.json().code).toBe('forbidden')
    })

    it('allows the same refund from a lead whose cap covers it', async () => {
      const response = await attemptRefund('lead', 8_500_000)
      expect(response.statusCode).toBe(201)
    })
  })

  describe('PII', () => {
    it('masks by default and requires the attribute to unmask', async () => {
      const scenario = await createScenario(harness, { failedWebhook: false })

      const masked = await harness.app.inject({
        method: 'GET',
        url: `/v1/customers/${scenario.customerId}`,
        headers: harness.as('analyst'),
      })
      expect(masked.statusCode).toBe(200)
      expect(masked.json().email).toMatch(/^.\*+@/)

      // The analyst holds `customer:read` but not the `pii_access` attribute.
      const refused = await harness.app.inject({
        method: 'GET',
        url: `/v1/customers/${scenario.customerId}?unmask=true`,
        headers: harness.as('analyst'),
      })
      expect(refused.statusCode).toBe(403)
    })

    it('audits every unmask, naming the field', async () => {
      const scenario = await createScenario(harness, { failedWebhook: false })

      const unmasked = await harness.app.inject({
        method: 'GET',
        url: `/v1/customers/${scenario.customerId}?unmask=true`,
        headers: harness.as('lead'),
      })
      expect(unmasked.statusCode).toBe(200)
      expect(unmasked.json().email).toContain('@example.com')

      const appClient = createPrismaClient({ databaseUrl: process.env.DATABASE_URL! })
      try {
        const entry = await withTenant(
          appClient,
          { organizationId: harness.organizationId },
          (db) =>
            db.auditLog.findFirst({
              where: { action: 'pii.unmasked', targetId: scenario.customerId },
            }),
        )
        expect(entry).not.toBeNull()
        expect(entry!.after).toMatchObject({ fields: ['email'] })
        expect(entry!.actorId).toBe(harness.userIds.lead)
      } finally {
        await appClient.$disconnect()
      }
    })
  })

  describe('sessions', () => {
    it('stops working the moment the session is revoked', async () => {
      // Revocation is checked on every request rather than baked into a token's
      // expiry, which is what makes SCIM deprovisioning within 60s possible.
      const token = await harness.login(
        (await harness.prisma.user.findUnique({
          where: { id: harness.userIds.analyst! },
          select: { email: true },
        }))!.email,
      )
      const headers = { authorization: `Bearer ${token}` }

      const before = await harness.app.inject({ method: 'GET', url: '/v1/auth/me', headers })
      expect(before.statusCode).toBe(200)

      const sessionId = (await harness.prisma.session.findFirst({
        where: { userId: harness.userIds.analyst! },
        orderBy: { createdAt: 'desc' },
      }))!.id
      await harness.prisma.session.update({
        where: { id: sessionId },
        data: { revokedAt: new Date(), revokedReason: 'test' },
      })

      const after = await harness.app.inject({ method: 'GET', url: '/v1/auth/me', headers })
      expect(after.statusCode).toBe(401)
    })

    it('reports the caller’s own grants', async () => {
      const response = await harness.app.inject({
        method: 'GET',
        url: '/v1/auth/me',
        headers: harness.as('lead'),
      })
      expect(response.statusCode).toBe(200)
      expect(response.json()).toMatchObject({
        organizationId: harness.organizationId,
        memberships: [
          expect.objectContaining({ role: 'SUPPORT_LEAD', approvalCapMinor: 10_000_000 }),
        ],
      })
    })
  })
})

/**
 * Phase 2 exit criterion: data residency is set at creation and immutable
 * thereafter.
 */
describe.skipIf(!hasDatabase)('organization provisioning', () => {
  let prisma: PrismaClient
  let service: OrganizationService
  let ownerUserId: string
  let organizationId: string

  beforeAll(async () => {
    prisma = ownerClient()
    service = new OrganizationService(
      prisma,
      MasterKey.fromBase64(
        process.env.MASTER_ENCRYPTION_KEY ?? Buffer.alloc(32, 7).toString('base64'),
      ),
    )

    const user = await prisma.user.create({
      data: {
        id: newUserId(),
        email: `founder.${Date.now()}@test.local`,
        status: 'ACTIVE',
      },
    })
    ownerUserId = user.id
  })

  afterAll(async () => {
    if (organizationId) {
      await prisma.organization.delete({ where: { id: organizationId } }).catch(() => undefined)
    }
    await prisma.user.delete({ where: { id: ownerUserId } }).catch(() => undefined)
    await prisma.$disconnect()
  })

  it('provisions a tenant with workspaces, an owner, and a data key', async () => {
    const organization = await service.create({
      name: 'Residency Test',
      dataRegion: 'EU',
      ownerUserId,
    })
    organizationId = organization.id

    expect(organization.dataRegion).toBe('EU')
    // Autonomy starts at L0 for every tenant. It is earned per category (§7.2),
    // never granted at signup.
    expect(organization.autonomyCeiling).toBe(0)

    const workspaces = await prisma.workspace.findMany({ where: { organizationId } })
    expect(workspaces.map((w) => w.name).sort()).toEqual(['production', 'sandbox'])

    // The crypto-shredding path exists from the first moment rows can.
    const key = await prisma.tenantEncryptionKey.findUnique({ where: { organizationId } })
    expect(key).not.toBeNull()
    expect(key!.wrappedKey.length).toBeGreaterThan(0)

    const membership = await prisma.membership.findFirst({
      where: { organizationId, userId: ownerUserId },
    })
    expect(membership?.role).toBe('ORG_OWNER')
  })

  it('refuses to change data residency, rather than ignoring the attempt', async () => {
    // Residency pins the database shard, the object store, the queue, and the
    // LLM provider region. Silently dropping the change would leave the caller
    // believing it took effect — which is how a residency violation happens.
    await expect(service.update(organizationId, ownerUserId, { dataRegion: 'US' })).rejects.toThrow(
      /Residency pins/,
    )

    const unchanged = await prisma.organization.findUnique({ where: { id: organizationId } })
    expect(unchanged!.dataRegion).toBe('EU')
  })

  it('still allows the mutable fields to change, and audits them', async () => {
    await service.update(organizationId, ownerUserId, { name: 'Renamed' })

    const renamed = await prisma.organization.findUnique({ where: { id: organizationId } })
    expect(renamed!.name).toBe('Renamed')

    const entry = await prisma.auditLog.findFirst({
      where: { organizationId, action: 'organization.updated' },
    })
    expect(entry).not.toBeNull()
    expect(entry!.before).toMatchObject({ name: 'Residency Test' })
    expect(entry!.after).toMatchObject({ name: 'Renamed' })
  })

  it('records creation in the audit chain', async () => {
    const entry = await prisma.auditLog.findFirst({
      where: { organizationId, action: 'organization.created' },
    })
    expect(entry).not.toBeNull()
    expect(entry!.after).toMatchObject({ dataRegion: 'EU' })
  })
})
