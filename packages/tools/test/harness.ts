/**
 * A minimal fixture harness for gateway tests.
 *
 * Deliberately does NOT reuse the API's harness: the gateway must be provable
 * without an HTTP server in front of it, because the orchestrator will call it
 * in process. Anything that only works through a route is not really a property
 * of the gateway.
 *
 * Fixtures are built with the OWNER client (bypasses RLS, like migrations); the
 * gateway runs on the APPLICATION client (subject to RLS). A test that passes
 * has passed against the constrained role.
 */
import {
  newCustomerId,
  newId,
  newOrderId,
  newOrganizationId,
  newPaymentId,
  newWorkspaceId,
} from '@axon/core'
import { createPrismaClient, type PrismaClient, type TenantScope } from '@axon/db'
import { createLogger } from '@axon/telemetry'
import {
  ConversationService,
  CustomerService,
  KnowledgeService,
  OrderService,
  PaymentService,
  RefundService,
  createServiceContext,
} from '@axon/services'
import { createStandardRegistry } from '../src/catalogue/index.js'
import { ToolGateway, type AutonomyLevel } from '../src/gateway.js'
import type { ToolServices } from '../src/types.js'

export const hasDatabase = Boolean(process.env.DATABASE_URL)

export interface GatewayHarness {
  gateway: ToolGateway
  /** Owner client — fixtures only. */
  prisma: PrismaClient
  /** Application client — what the gateway uses. */
  appPrisma: PrismaClient
  scope: TenantScope
  organizationId: string
  workspaceId: string
  close: () => Promise<void>
}

export async function createGatewayHarness(
  options: { autonomyLevel?: AutonomyLevel } = {},
): Promise<GatewayHarness> {
  const prisma = createPrismaClient({
    databaseUrl: process.env.DIRECT_DATABASE_URL ?? process.env.DATABASE_URL!,
  })
  const appPrisma = createPrismaClient({ databaseUrl: process.env.DATABASE_URL! })

  const organizationId = newOrganizationId()
  const workspaceId = newWorkspaceId()

  await prisma.organization.create({
    data: {
      id: organizationId,
      name: `gateway-${organizationId}`,
      status: 'ACTIVE',
      // L4 by default so tests exercise the pipeline rather than stopping at
      // the autonomy gate. The gate has its own tests.
      autonomyCeiling: options.autonomyLevel ?? 4,
      workspaces: { create: { id: workspaceId, name: 'test', environment: 'SANDBOX' } },
    },
  })

  const serviceContext = createServiceContext(appPrisma)
  const services: ToolServices = {
    context: serviceContext,
    customers: new CustomerService(serviceContext),
    orders: new OrderService(serviceContext),
    payments: new PaymentService(serviceContext),
    refunds: new RefundService(serviceContext),
    conversations: new ConversationService(serviceContext),
    knowledge: new KnowledgeService(serviceContext),
  }

  const gateway = new ToolGateway({
    registry: createStandardRegistry(),
    prisma: appPrisma,
    services,
    logger: createLogger({ serviceName: 'gateway-test', level: 'error', pretty: false }),
  })

  return {
    gateway,
    prisma,
    appPrisma,
    scope: { organizationId, workspaceId },
    organizationId,
    workspaceId,
    close: async () => {
      await prisma.organization.delete({ where: { id: organizationId } }).catch(() => undefined)
      await prisma.$disconnect()
      await appPrisma.$disconnect()
    },
  }
}

export interface ScenarioOptions {
  orderStatus?: 'PAYMENT_FAILED' | 'CONFIRMED' | 'DELIVERED' | 'SHIPPED'
  captured?: boolean
  amountMinor?: number
  deliveredDaysAgo?: number | null
  failedWebhook?: boolean
  digitalGoods?: boolean
}

const DAY_MS = 24 * 60 * 60 * 1000

/** The §23.1 fixture by default: captured payment, dead webhook, stranded order. */
export async function createScenario(
  harness: GatewayHarness,
  options: ScenarioOptions = {},
): Promise<{ customerId: string; orderId: string; paymentId: string; conversationId: string }> {
  const {
    orderStatus = 'PAYMENT_FAILED',
    captured = true,
    amountMinor = 499900,
    deliveredDaysAgo = null,
    failedWebhook = true,
    digitalGoods = false,
  } = options

  const { prisma, organizationId, workspaceId } = harness
  const now = Date.now()
  const customerId = newCustomerId()
  const orderId = newOrderId()
  const paymentId = newPaymentId()
  const conversationId = newId('cnv')

  await prisma.customer.create({
    data: {
      id: customerId,
      organizationId,
      workspaceId,
      name: 'Gateway Customer',
      email: 'gateway.customer@example.com',
      externalRef: `CUST-${customerId.slice(-6)}`,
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
      placedAt: new Date(now - 2 * DAY_MS),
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
      status: captured ? 'CAPTURED' : 'FAILED',
      amountMinor,
      currency: 'INR',
      method: 'card',
      cardLast4: '4242',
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

  await prisma.conversation.create({
    data: {
      id: conversationId,
      organizationId,
      workspaceId,
      customerId,
      channel: 'WEB_CHAT',
      subject: 'Payment deducted, order failed',
      status: 'OPEN',
    },
  })

  return { customerId, orderId, paymentId, conversationId }
}

export const AGENT_ACTOR = { type: 'AGENT' as const, id: 'resolution_agent' }
