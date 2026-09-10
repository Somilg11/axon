/**
 * Payments, the transaction ledger, and webhook recovery.
 *
 * `retryWebhook` is the Phase 1 deliverable that Phase 6 will prove the thesis
 * with: the reference scenario (§23.1) is a captured payment whose webhook
 * failed three times, leaving the order stranded. This method re-drives that
 * delivery and lets the order catch up — deterministically, with no AI involved.
 */
import { InvariantViolationError, NotFoundError, newId } from '@axon/core'
import { appendAudit, tenantWhere, type Prisma, type TenantScope } from '@axon/db'
import { derivePaymentStatus, orderStateMachine, type PaymentStatus } from '@axon/domain'
import type { ServiceContext, WriteOptions } from './context.js'
import { toPayment, toTransaction, toWebhookDelivery } from './serializers.js'
import { mapPage, toPage, toPrismaArgs, type PaginationParams } from '../lib/pagination.js'

export interface ListPaymentsFilters {
  status?: PaymentStatus
  orderId?: string
  externalRef?: string
}

export class PaymentService {
  constructor(private readonly context: ServiceContext) {}

  private get prisma() {
    return this.context.prisma
  }

  async list(scope: TenantScope, filters: ListPaymentsFilters, page: PaginationParams) {
    const where: Prisma.PaymentWhereInput = {
      ...tenantWhere(scope),
      ...(filters.status ? { status: filters.status } : {}),
      ...(filters.orderId ? { orderId: filters.orderId } : {}),
      ...(filters.externalRef ? { externalRef: filters.externalRef } : {}),
    }
    const rows = await this.prisma.payment.findMany({ where, ...toPrismaArgs(page) })
    return mapPage(toPage(rows, page.limit), toPayment)
  }

  async getOrThrow(scope: TenantScope, paymentId: string) {
    const payment = await this.prisma.payment.findFirst({
      where: { id: paymentId, ...tenantWhere(scope) },
    })
    if (!payment) throw new NotFoundError('Payment', paymentId)
    return payment
  }

  /** Captured and refunded totals for one payment, from the ledger. */
  async totals(scope: TenantScope, paymentId: string) {
    const rows = await this.prisma.transaction.groupBy({
      by: ['type'],
      where: { paymentId, ...tenantWhere(scope) },
      _sum: { amountMinor: true },
    })
    const sumOf = (type: string) => rows.find((row) => row.type === type)?._sum.amountMinor ?? 0
    return {
      capturedMinor: sumOf('CAPTURE'),
      refundedMinor: Math.abs(sumOf('REFUND') + sumOf('CHARGEBACK')),
    }
  }

  async detail(scope: TenantScope, paymentId: string) {
    const payment = await this.getOrThrow(scope, paymentId)
    const [totals, transactions] = await Promise.all([
      this.totals(scope, paymentId),
      this.prisma.transaction.findMany({
        where: { paymentId, ...tenantWhere(scope) },
        orderBy: { occurredAt: 'asc' },
      }),
    ])

    return {
      ...toPayment(payment),
      ...totals,
      transactions: transactions.map(toTransaction),
    }
  }

  async listWebhooks(scope: TenantScope, paymentId: string) {
    await this.getOrThrow(scope, paymentId)
    const rows = await this.prisma.webhookDelivery.findMany({
      where: { paymentId, ...tenantWhere(scope) },
      orderBy: { createdAt: 'desc' },
    })
    return rows.map(toWebhookDelivery)
  }

  /**
   * Re-drive a failed provider webhook and let the order catch up.
   *
   * Deliberately returns the order status BEFORE and AFTER. An endpoint that
   * answered `{ ok: true }` would make independent verification impossible —
   * and every write in AXON must be provable by a subsequent read against
   * `expected_state_after` (§4.2). Phase 8's verification step compares exactly
   * these two fields.
   *
   * Idempotent by construction: a webhook already DELIVERED is a no-op that
   * reports what it found, so a retry storm cannot confirm an order twice.
   */
  async retryWebhook(
    scope: TenantScope,
    paymentId: string,
    options: WriteOptions & { runId?: string } = {},
  ) {
    const payment = await this.getOrThrow(scope, paymentId)
    const order = await this.prisma.order.findFirst({
      where: { id: payment.orderId, ...tenantWhere(scope) },
    })
    if (!order) throw new NotFoundError('Order', payment.orderId)

    const webhook = await this.prisma.webhookDelivery.findFirst({
      where: { paymentId, ...tenantWhere(scope) },
      orderBy: { createdAt: 'desc' },
    })
    if (!webhook) {
      throw new NotFoundError('Webhook delivery for payment', paymentId)
    }

    const orderStatusBefore = order.status

    if (webhook.status === 'DELIVERED') {
      return {
        delivered: true,
        attempts: webhook.attempts,
        webhook: toWebhookDelivery(webhook),
        orderStatusBefore,
        orderStatusAfter: orderStatusBefore,
        orderChanged: false,
      }
    }

    // The world must actually support the recovery. Re-delivering the webhook
    // for a payment that never captured would confirm an unpaid order — the
    // exact failure the order guard exists to stop, checked here BEFORE any
    // write rather than discovered halfway through one.
    const totals = await this.totals(scope, paymentId)
    if (totals.capturedMinor < order.amountMinor) {
      throw new InvariantViolationError(
        'webhook.retry_requires_capture',
        `Cannot replay webhook: captured ${totals.capturedMinor} of ${order.amountMinor} minor units.`,
        { paymentId, capturedMinor: totals.capturedMinor, orderAmountMinor: order.amountMinor },
      )
    }

    const now = this.context.clock.now()

    // One transaction: the delivery record and the order status move together
    // or not at all. A partial application here is the "webhook says delivered
    // but the order never moved" bug, which is the bug we are fixing.
    const result = await this.context.atomic(async (tx) => {
      const deliveredWebhook = await tx.webhookDelivery.update({
        where: { id: webhook.id },
        data: {
          status: 'DELIVERED',
          attempts: webhook.attempts + 1,
          lastAttemptAt: now,
          deliveredAt: now,
          lastError: null,
        },
      })

      let orderStatus = orderStatusBefore
      if (orderStateMachine.canTransition(order.status, 'CONFIRMED')) {
        orderStateMachine.assert(order.status, 'CONFIRMED', {
          capturedMinor: totals.capturedMinor,
          refundedMinor: totals.refundedMinor,
          orderAmountMinor: order.amountMinor,
          hasPendingShipment: false,
        })
        const updated = await tx.order.update({
          where: { id: order.id },
          data: { status: 'CONFIRMED' },
        })
        orderStatus = updated.status
      }

      if (options.runId) {
        await tx.transaction.create({
          data: {
            id: newId('tc'),
            organizationId: scope.organizationId,
            workspaceId: payment.workspaceId,
            paymentId,
            type: 'ADJUSTMENT',
            amountMinor: 0,
            currency: payment.currency,
            runId: options.runId,
            metadata: { action: 'webhook_replay', webhookId: webhook.id },
            occurredAt: now,
          },
        })
      }

      await appendAudit(tx, {
        organizationId: scope.organizationId,
        workspaceId: payment.workspaceId,
        actorType: options.actor?.type ?? 'SYSTEM',
        actorId: options.actor?.id ?? null,
        action: 'payment.webhook_replayed',
        targetType: 'payment',
        targetId: paymentId,
        before: { orderStatus: orderStatusBefore, webhookStatus: webhook.status },
        after: { orderStatus, webhookStatus: 'DELIVERED' },
        requestId: options.requestId ?? null,
      })

      return { deliveredWebhook, orderStatusAfter: orderStatus }
    })

    return {
      delivered: true,
      attempts: result.deliveredWebhook.attempts,
      webhook: toWebhookDelivery(result.deliveredWebhook),
      orderStatusBefore,
      orderStatusAfter: result.orderStatusAfter,
      orderChanged: result.orderStatusAfter !== orderStatusBefore,
    }
  }

  /** Recomputes the status projection from the ledger. Never incremented. */
  async syncStatus(scope: TenantScope, paymentId: string) {
    const payment = await this.getOrThrow(scope, paymentId)
    const totals = await this.totals(scope, paymentId)
    const next = derivePaymentStatus({
      current: payment.status,
      capturedMinor: totals.capturedMinor,
      refundedMinor: totals.refundedMinor,
    })
    if (next === payment.status) return toPayment(payment)
    const updated = await this.prisma.payment.update({
      where: { id: payment.id },
      data: { status: next },
    })
    return toPayment(updated)
  }
}
