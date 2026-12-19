/**
 * Integration test harness.
 *
 * These tests run against a REAL Postgres, not a mock. The rules being verified
 * — transition guards, refund arithmetic, idempotency under a unique
 * constraint, and now row-level security — are enforced partly by the database
 * itself, so a mocked client would verify the mock and prove nothing.
 *
 * Every test file provisions its own organization, workspace, and users, so
 * files never see each other's rows and nothing collides with the development
 * seed. Teardown deletes the organization and the users; the schema's cascades
 * take everything else.
 *
 * Note which client is used where. Fixtures are created with the OWNER client,
 * which bypasses RLS — the same role migrations and seeds use. The application
 * under test connects as `axon_app`, which does not. That asymmetry is the
 * point: it means a test that passes has passed against the constrained role.
 */
import { hashPassword } from '@axon/crypto'
import {
  newCustomerId,
  newId,
  newOrderId,
  newOrganizationId,
  newPaymentId,
  newUserId,
  newWorkspaceId,
} from '@axon/core'
import { createPrismaClient, type PrismaClient } from '@axon/db'
import { createLogger } from '@axon/telemetry'
import type { Redis } from 'ioredis'
import { loadApiEnv } from '../../src/env.js'
import { buildServer } from '../../src/server.js'
import type { ModelPort } from '@axon/agents'
import type { KnowledgeModels } from '@axon/knowledge'

/** Rate limiting has its own test; here an in-memory store is fine. */
const redisStub = { ping: async () => 'PONG' } as unknown as Redis

export const TEST_PASSWORD = 'harness-password-123'

/** The owner connection, used only to build fixtures. */
export function ownerClient(): PrismaClient {
  return createPrismaClient({
    databaseUrl: process.env.DIRECT_DATABASE_URL ?? process.env.DATABASE_URL!,
  })
}

export type SeedRole =
  'ORG_OWNER' | 'SUPPORT_LEAD' | 'SUPPORT_AGENT' | 'ANALYST' | 'BILLING_MANAGER' | 'VIEWER'

export interface SeedMember {
  key: string
  role: SeedRole
  /** Null scopes the grant to the whole organization. */
  workspaceId?: string | null
  queueId?: string | null
  approvalCapMinor?: number | null
  piiAccess?: boolean
}

export interface TestHarness {
  app: Awaited<ReturnType<typeof buildServer>>
  /** Owner client. Bypasses RLS — fixtures only, never assertions about access. */
  prisma: PrismaClient
  organizationId: string
  workspaceId: string
  queueId: string
  /** Bearer headers per member key, ready to spread into `inject`. */
  headers: Record<string, string>
  as: (memberKey: string) => Record<string, string>
  userIds: Record<string, string>
  login: (email: string, password?: string) => Promise<string>
  close: () => Promise<void>
}

const DEFAULT_MEMBERS: SeedMember[] = [
  // Organization-wide owner. Most existing tests act as this.
  {
    key: 'owner',
    role: 'ORG_OWNER',
    workspaceId: null,
    piiAccess: true,
    approvalCapMinor: 100_000_000,
  },
]

export async function createHarness(
  members: SeedMember[] = DEFAULT_MEMBERS,
  agentModel?: ModelPort,
  knowledgeModels?: KnowledgeModels,
): Promise<TestHarness> {
  const prisma = ownerClient()
  const organizationId = newOrganizationId()
  const workspaceId = newWorkspaceId()
  const queueId = newId('ws')

  await prisma.organization.create({
    data: {
      id: organizationId,
      name: `test-${organizationId}`,
      status: 'ACTIVE',
      workspaces: { create: { id: workspaceId, name: 'test', environment: 'SANDBOX' } },
    },
  })

  await prisma.queue.create({
    data: { id: queueId, organizationId, workspaceId, name: 'default' },
  })

  const passwordHash = await hashPassword(TEST_PASSWORD)
  const userIds: Record<string, string> = {}
  const emails: Record<string, string> = {}

  const roster = members.length > 0 ? members : DEFAULT_MEMBERS
  for (const member of roster) {
    const userId = newUserId()
    const email = `${member.key}.${userId.slice(-8).toLowerCase()}@test.local`
    userIds[member.key] = userId
    emails[member.key] = email

    await prisma.user.create({
      data: { id: userId, email, name: member.key, passwordHash, status: 'ACTIVE' },
    })

    await prisma.membership.create({
      data: {
        id: newId('usr'),
        userId,
        organizationId,
        workspaceId: member.workspaceId === undefined ? workspaceId : member.workspaceId,
        queueId: member.queueId ?? null,
        role: member.role,
        approvalCapMinor: member.approvalCapMinor ?? null,
        piiAccess: member.piiAccess ?? false,
        acceptedAt: new Date(),
      },
    })
  }

  const env = loadApiEnv({
    NODE_ENV: 'test',
    // The APPLICATION role, so every assertion runs against row-level security.
    DATABASE_URL: process.env.DATABASE_URL!,
    DIRECT_DATABASE_URL: process.env.DIRECT_DATABASE_URL,
    REDIS_URL: 'redis://localhost:6379',
    LOG_LEVEL: 'error',
    MASTER_ENCRYPTION_KEY:
      process.env.MASTER_ENCRYPTION_KEY ?? Buffer.alloc(32, 7).toString('base64'),
    SESSION_SECRET: process.env.SESSION_SECRET ?? 'test-session-secret-at-least-32-chars',
  })

  const appPrisma = createPrismaClient({ databaseUrl: env.DATABASE_URL })

  const app = await buildServer(
    { env, prisma: appPrisma, redis: redisStub, agentModel, knowledgeModels },
    createLogger({ serviceName: 'test', level: 'error', pretty: false }),
  )

  async function login(email: string, password = TEST_PASSWORD): Promise<string> {
    const response = await app.inject({
      method: 'POST',
      url: '/v1/auth/login',
      payload: { email, password },
    })
    if (response.statusCode !== 200) {
      throw new Error(`Login failed for ${email}: ${response.statusCode} ${response.body}`)
    }
    return response.json().token
  }

  const tokens: Record<string, string> = {}
  for (const member of roster) {
    tokens[member.key] = await login(emails[member.key]!)
  }

  const headersFor = (key: string): Record<string, string> => {
    const token = tokens[key]
    if (!token) throw new Error(`No seeded member "${key}" in this harness.`)
    // The workspace header is a request, not an assertion: authentication
    // checks it against the caller's grants.
    return { authorization: `Bearer ${token}`, 'x-axon-workspace': workspaceId }
  }

  return {
    app,
    prisma,
    organizationId,
    workspaceId,
    queueId,
    userIds,
    login,
    headers: headersFor(roster[0]!.key),
    as: headersFor,
    close: async () => {
      await app.close()
      // Cascades from the organization clear every tenant-scoped child table.
      await prisma.organization.delete({ where: { id: organizationId } }).catch(() => undefined)
      // Users are not tenant-scoped, so they are removed explicitly.
      await prisma.user
        .deleteMany({ where: { id: { in: Object.values(userIds) } } })
        .catch(() => undefined)
      await prisma.$disconnect()
      await appPrisma.$disconnect()
    },
  }
}

export interface ScenarioOptions {
  orderStatus?:
    | 'CREATED'
    | 'PAYMENT_PENDING'
    | 'PAYMENT_FAILED'
    | 'CONFIRMED'
    | 'SHIPPED'
    | 'DELIVERED'
    | 'CANCELLED'
  paymentStatus?: 'CREATED' | 'AUTHORIZED' | 'CAPTURED' | 'FAILED'
  amountMinor?: number
  digitalGoods?: boolean
  /** Write the CAPTURE ledger entry. Off to model "status says paid, ledger disagrees". */
  captured?: boolean
  deliveredDaysAgo?: number | null
  placedDaysAgo?: number
  /** Create a failed webhook delivery — the §23.1 fixture. */
  failedWebhook?: boolean
  /** Route the conversation to a queue, for relation-scoping tests. */
  queueId?: string | null
  assigneeId?: string | null
}

export interface Scenario {
  customerId: string
  orderId: string
  paymentId: string
}

const DAY_MS = 24 * 60 * 60 * 1000

/**
 * Builds one coherent customer → order → payment → ledger → webhook chain.
 *
 * Defaults describe the reference scenario of §23.1: a captured payment whose
 * webhook failed three times, leaving the order stranded at PAYMENT_FAILED.
 */
export async function createScenario(
  harness: TestHarness,
  options: ScenarioOptions = {},
): Promise<Scenario> {
  const {
    orderStatus = 'PAYMENT_FAILED',
    paymentStatus = 'CAPTURED',
    amountMinor = 499900,
    digitalGoods = false,
    captured = true,
    deliveredDaysAgo = null,
    placedDaysAgo = 1,
    failedWebhook = true,
  } = options

  const { prisma, organizationId, workspaceId } = harness
  const now = Date.now()
  const customerId = newCustomerId()
  const orderId = newOrderId()
  const paymentId = newPaymentId()

  await prisma.customer.create({
    data: {
      id: customerId,
      organizationId,
      workspaceId,
      externalRef: `CUST-${customerId.slice(-6)}`,
      name: 'Test Customer',
      email: `${customerId.slice(-8).toLowerCase()}@example.com`,
    },
  })

  await prisma.order.create({
    data: {
      id: orderId,
      organizationId,
      workspaceId,
      customerId,
      externalRef: `ORD-${orderId.slice(-6)}`,
      status: orderStatus,
      amountMinor,
      currency: 'INR',
      digitalGoods,
      placedAt: new Date(now - placedDaysAgo * DAY_MS),
      deliveredAt: deliveredDaysAgo === null ? null : new Date(now - deliveredDaysAgo * DAY_MS),
    },
  })

  await prisma.payment.create({
    data: {
      id: paymentId,
      organizationId,
      workspaceId,
      orderId,
      externalRef: `PAY-${paymentId.slice(-6)}`,
      status: paymentStatus,
      amountMinor,
      currency: 'INR',
      method: 'upi',
      capturedAt: captured ? new Date(now - 2 * 60 * 60 * 1000) : null,
    },
  })

  if (captured) {
    await prisma.transaction.create({
      data: {
        id: newId('tc'),
        organizationId,
        workspaceId,
        paymentId,
        type: 'CAPTURE',
        amountMinor,
        currency: 'INR',
        occurredAt: new Date(now - 2 * 60 * 60 * 1000),
      },
    })
  }

  if (failedWebhook) {
    await prisma.webhookDelivery.create({
      data: {
        id: newId('tc'),
        organizationId,
        workspaceId,
        paymentId,
        event: 'payment.captured',
        status: 'FAILED',
        attempts: 3,
        lastError: '504 Gateway Timeout',
        lastAttemptAt: new Date(now - 90 * 60 * 1000),
      },
    })
  }

  return { customerId, orderId, paymentId }
}

/** Creates a conversation directly, for relation-scoping tests. */
export async function createConversationRow(
  harness: TestHarness,
  options: { queueId?: string | null; assigneeId?: string | null; customerId?: string } = {},
): Promise<string> {
  const id = newId('cnv')
  await harness.prisma.conversation.create({
    data: {
      id,
      organizationId: harness.organizationId,
      workspaceId: harness.workspaceId,
      customerId: options.customerId ?? null,
      channel: 'WEB_CHAT',
      subject: 'Test conversation',
      status: 'OPEN',
      queueId: options.queueId === undefined ? harness.queueId : options.queueId,
      assigneeId: options.assigneeId ?? null,
    },
  })
  return id
}

/** Unique per call, so tests never accidentally share an idempotency record. */
export function idempotencyKey(prefix = 'test'): string {
  return `${prefix}-${newId('idm')}`
}

export const hasDatabase = Boolean(process.env.DATABASE_URL)
