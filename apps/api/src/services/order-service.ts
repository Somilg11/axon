/**
 * Orders: reads, aggregates, and guarded status changes.
 *
 * The aggregates are the interesting part. `capturedMinor` and `refundedMinor`
 * are computed from the transaction ledger on every read rather than stored on
 * the order, because a stored counter that is incremented twice is a corrupted
 * invariant — and the invariant in question is the one standing between a
 * customer and a double refund.
 */
import { NotFoundError, type Clock } from '@axon/core'
import { appendAudit, tenantWhere, type Prisma, type TenantScope } from '@axon/db'
import { orderStateMachine, type OrderStatus, isShipmentInFlight } from '@axon/domain'
import type { ServiceContext, WriteOptions } from './context.js'
import { toOrder } from './serializers.js'
import { mapPage, toPage, toPrismaArgs, type PaginationParams } from '../lib/pagination.js'

export interface OrderAggregates {
  capturedMinor: number
  refundedMinor: number
  paymentCount: number
  hasInFlightShipment: boolean
}

export interface ListOrdersFilters {
  status?: OrderStatus
  customerId?: string
  externalRef?: string
}

export class OrderService {
  constructor(private readonly context: ServiceContext) {}

  private get prisma() {
    return this.context.prisma
  }

  async list(scope: TenantScope, filters: ListOrdersFilters, page: PaginationParams) {
    const where: Prisma.OrderWhereInput = {
      ...tenantWhere(scope),
      ...(filters.status ? { status: filters.status } : {}),
      ...(filters.customerId ? { customerId: filters.customerId } : {}),
      ...(filters.externalRef ? { externalRef: filters.externalRef } : {}),
    }

    const rows = await this.prisma.order.findMany({ where, ...toPrismaArgs(page) })
    return mapPage(toPage(rows, page.limit), toOrder)
  }

  async getOrThrow(scope: TenantScope, orderId: string) {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, ...tenantWhere(scope) },
    })
    // Scoped by tenant in the same query rather than fetched then checked: a
    // find-then-compare leaks existence through timing and through the error
    // path, and is one refactor away from forgetting the compare.
    if (!order) throw new NotFoundError('Order', orderId)
    return order
  }

  /**
   * Money and fulfilment facts for one order, derived from the ledger.
   *
   * This is what makes §23.1 solvable: an order sitting at PAYMENT_FAILED whose
   * `capturedMinor` equals its amount is definitively a webhook failure, not a
   * failed payment. No amount of reading `order.status` alone can tell you that.
   */
  async aggregates(scope: TenantScope, orderId: string): Promise<OrderAggregates> {
    const [payments, shipments] = await Promise.all([
      this.prisma.payment.findMany({
        where: { orderId, ...tenantWhere(scope) },
        select: { id: true },
      }),
      this.prisma.shipment.findMany({
        where: { orderId, ...tenantWhere(scope) },
        select: { status: true },
      }),
    ])

    const paymentIds = payments.map((payment) => payment.id)
    const totals = paymentIds.length
      ? await this.prisma.transaction.groupBy({
          by: ['type'],
          where: { paymentId: { in: paymentIds }, ...tenantWhere(scope) },
          _sum: { amountMinor: true },
        })
      : []

    const sumOf = (type: string) => totals.find((row) => row.type === type)?._sum.amountMinor ?? 0

    return {
      capturedMinor: sumOf('CAPTURE'),
      // Refunds and chargebacks are stored negative so the ledger sums to a net
      // position; callers want a positive magnitude.
      refundedMinor: Math.abs(sumOf('REFUND') + sumOf('CHARGEBACK')),
      paymentCount: payments.length,
      hasInFlightShipment: shipments.some((shipment) => isShipmentInFlight(shipment.status)),
    }
  }

  async detail(scope: TenantScope, orderId: string) {
    const order = await this.getOrThrow(scope, orderId)
    const aggregates = await this.aggregates(scope, orderId)
    const context = {
      ...aggregates,
      orderAmountMinor: order.amountMinor,
      hasPendingShipment: aggregates.hasInFlightShipment,
    }

    const allowed = orderStateMachine.allowedFrom(order.status)

    return {
      ...toOrder(order),
      ...aggregates,
      allowedTransitions: [...allowed],
      // Evaluated against the live world, so a UI can grey out "cancel" AND say
      // why, without a second round trip or a duplicated copy of the rules.
      actions: allowed.map((to) => {
        const verdict = orderStateMachine.evaluate(order.status, to, context)
        return {
          action: `transition:${to}`,
          allowed: verdict.allowed,
          ...(verdict.rule ? { rule: verdict.rule } : {}),
          ...(verdict.reason ? { reason: verdict.reason } : {}),
        }
      }),
    }
  }

  /**
   * The only path that mutates order status anywhere in AXON.
   *
   * From Phase 3 the `update_order_status` MCP tool calls exactly this, which
   * is what makes "allowed transitions only" in the tool registry a fact rather
   * than a hope.
   */
  async updateStatus(
    scope: TenantScope,
    orderId: string,
    nextStatus: OrderStatus,
    options: WriteOptions & { reason?: string; clock?: Clock } = {},
  ) {
    const clock = options.clock ?? this.context.clock
    const order = await this.getOrThrow(scope, orderId)
    const aggregates = await this.aggregates(scope, orderId)

    orderStateMachine.assert(order.status, nextStatus, {
      ...aggregates,
      orderAmountMinor: order.amountMinor,
      hasPendingShipment: aggregates.hasInFlightShipment,
    })

    return this.context.atomic(async (db) => {
      const updated = await db.order.update({
        where: { id: order.id },
        data: {
          status: nextStatus,
          // Recorded on the transition that establishes it, not by a nightly job.
          ...(nextStatus === 'DELIVERED' ? { deliveredAt: clock.now() } : {}),
        },
      })

      // Written in the same transaction as the change. An audit row that
      // commits when the change rolls back is a lie in the ledger.
      await appendAudit(db, {
        organizationId: scope.organizationId,
        workspaceId: order.workspaceId,
        actorType: options.actor?.type ?? 'SYSTEM',
        actorId: options.actor?.id ?? null,
        action: 'order.status_changed',
        targetType: 'order',
        targetId: order.id,
        before: { status: order.status },
        after: { status: nextStatus, reason: options.reason ?? null },
        requestId: options.requestId ?? null,
      })

      return toOrder(updated)
    })
  }
}
