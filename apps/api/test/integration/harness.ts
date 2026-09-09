/**
 * Integration test harness.
 *
 * These tests run against a REAL Postgres, not a mock. The rules being verified
 * — transition guards, refund arithmetic, idempotency under a unique
 * constraint — are enforced partly by the database itself, so a mocked client
 * would verify the mock and prove nothing about the system.
 *
 * Every test file gets its own organization and workspace with generated ids,
 * so files can run in parallel, tests never see each other's rows, and nothing
 * collides with the development seed. Teardown deletes the organization; the
 * schema's cascades take everything else with it.
 */
import { createPrismaClient, type PrismaClient } from '@axon/db'
import {
  newCustomerId,
  newId,
  newOrderId,
  newOrganizationId,
  newPaymentId,
  newWorkspaceId,
} from '@axon/core'
import { createLogger } from '@axon/telemetry'
import type { Redis } from 'ioredis'
import { loadApiEnv } from '../../src/env.js'
import { buildServer } from '../../src/server.js'

/** Rate limiting is exercised in its own test; here an in-memory store is fine. */
const redisStub = { ping: async () => 'PONG' } as unknown as Redis

export interface TestHarness {
  app: Awaited<ReturnType<typeof buildServer>>
  prisma: PrismaClient
  organizationId: string
  workspaceId: string
  /** Headers every scoped request needs. */
  headers: Record<string, string>
  close: () => Promise<void>
}

export async function createHarness(): Promise<TestHarness> {
  // The sanctioned constructor, so tests exercise the same client configuration
  // production uses — including the redacting query logger.
  const prisma = createPrismaClient({ databaseUrl: process.env.DATABASE_URL! })
  const organizationId = newOrganizationId()
  const workspaceId = newWorkspaceId()

  await prisma.organization.create({
    data: {
      id: organizationId,
      name: `test-${organizationId}`,
      status: 'ACTIVE',
      workspaces: { create: { id: workspaceId, name: 'test', environment: 'SANDBOX' } },
    },
  })

  const env = loadApiEnv({
    NODE_ENV: 'test',
    DATABASE_URL: process.env.DATABASE_URL!,
    REDIS_URL: 'redis://localhost:6379',
    LOG_LEVEL: 'error',
  })

  const app = await buildServer(
    { env, prisma, redis: redisStub },
    createLogger({ serviceName: 'test', level: 'error', pretty: false }),
  )

  return {
    app,
    prisma,
    organizationId,
    workspaceId,
    headers: { 'x-axon-workspace-id': workspaceId },
    close: async () => {
      await app.close()
      // Cascades from the organization clear every child table.
      await prisma.organization.delete({ where: { id: organizationId } }).catch(() => undefined)
      await prisma.$disconnect()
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

/** Unique per call, so tests never accidentally share an idempotency record. */
export function idempotencyKey(prefix = 'test'): string {
  return `${prefix}-${newId('idm')}`
}

export const hasDatabase = Boolean(process.env.DATABASE_URL)
