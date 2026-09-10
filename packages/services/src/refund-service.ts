/**
 * Refunds — eligibility, creation, and the ledger write.
 *
 * Two things this service does NOT do, on purpose:
 *
 *   * It does not decide whether the *caller* is allowed to refund this much.
 *     That is authority, and it belongs to the policy engine and the approval
 *     cap in Phase 8. Mixing it in here would put a cap somewhere a prompt can
 *     eventually reach.
 *   * It does not talk to a payment gateway. v1 records the movement; the
 *     `PaymentGateway` interface (docs/phases.md) is implemented in Phase 14.
 */
import { ConflictError, InvariantViolationError, NotFoundError, newId } from '@axon/core'
import { appendAudit, tenantWhere, type Prisma, type TenantScope } from '@axon/db'
import { ledgerTotals } from './ledger.js'
import {
  DEFAULT_REFUND_POLICY,
  derivePaymentStatus,
  evaluateRefundEligibility,
  type RefundPolicy,
} from '@axon/domain'
import type { ActorRef, ServiceContext } from './context.js'
import { toRefund } from './serializers.js'
import { mapPage, toPage, toPrismaArgs, type PaginationParams } from './pagination.js'

export interface CreateRefundInput {
  paymentId: string
  amountMinor: number
  reason?: string
  /** Set when an agent initiates the refund, so compensation can find it (§4.1). */
  runId?: string
  /** Derived from (run_id, payment_id) upstream; a retry cannot double-refund. */
  idempotencyKey?: string
  actor?: ActorRef
  requestId?: string
}

export class RefundService {
  constructor(private readonly context: ServiceContext) {}

  private get prisma() {
    return this.context.prisma
  }

  async list(
    scope: TenantScope,
    filters: { status?: string; orderId?: string; paymentId?: string },
    page: PaginationParams,
  ) {
    const where: Prisma.RefundWhereInput = {
      ...tenantWhere(scope),
      ...(filters.status ? { status: filters.status as Prisma.EnumRefundStatusFilter } : {}),
      ...(filters.orderId ? { orderId: filters.orderId } : {}),
      ...(filters.paymentId ? { paymentId: filters.paymentId } : {}),
    }
    const rows = await this.prisma.refund.findMany({ where, ...toPrismaArgs(page) })
    return mapPage(toPage(rows, page.limit), toRefund)
  }

  /**
   * Answers "could this refund happen" without performing it.
   *
   * Exposed as its own endpoint because the approval card, the agent's
   * investigation, and the UI all need the answer *before* anyone commits. A
   * caller that can only learn eligibility by attempting the write will
   * eventually attempt the write.
   */
  async checkEligibility(
    scope: TenantScope,
    paymentId: string,
    requestedMinor: number,
    policy: RefundPolicy = DEFAULT_REFUND_POLICY,
  ) {
    const { order, payment, totals } = await this.load(scope, paymentId)

    return evaluateRefundEligibility({
      order: {
        status: order.status,
        placedAt: order.placedAt,
        deliveredAt: order.deliveredAt,
        digitalGoods: order.digitalGoods,
        amountMinor: order.amountMinor,
        currency: order.currency,
      },
      payment: {
        status: payment.status,
        capturedMinor: totals.capturedMinor,
        currency: payment.currency,
      },
      alreadyRefundedMinor: totals.refundedMinor,
      requestedMinor,
      now: this.context.clock.now(),
      policy,
    })
  }

  async create(scope: TenantScope, input: CreateRefundInput, policy = DEFAULT_REFUND_POLICY) {
    const { order, payment, totals } = await this.load(scope, input.paymentId)

    const eligibility = evaluateRefundEligibility({
      order: {
        status: order.status,
        placedAt: order.placedAt,
        deliveredAt: order.deliveredAt,
        digitalGoods: order.digitalGoods,
        amountMinor: order.amountMinor,
        currency: order.currency,
      },
      payment: {
        status: payment.status,
        capturedMinor: totals.capturedMinor,
        currency: payment.currency,
      },
      alreadyRefundedMinor: totals.refundedMinor,
      requestedMinor: input.amountMinor,
      now: this.context.clock.now(),
      policy,
    })

    if (!eligibility.eligible) {
      // Every violation travels with the error, not just the first, so the
      // caller can render the whole picture rather than discovering the next
      // reason on the next attempt.
      const first = eligibility.violations[0]!
      throw new InvariantViolationError(first.rule, first.message, {
        violations: eligibility.violations,
        maxRefundableMinor: eligibility.maxRefundableMinor,
      })
    }

    const now = this.context.clock.now()

    // The refund row, the ledger entry, and the two status projections move
    // together. Anything less and a crash mid-write leaves money unaccounted
    // for in a way no read can reconstruct.
    return this.context.atomic(async (db) => {
      if (input.idempotencyKey) {
        const existing = await db.refund.findFirst({
          where: { workspaceId: scope.workspaceId!, idempotencyKey: input.idempotencyKey },
        })
        if (existing) return { refund: toRefund(existing), replayed: true }
      }

      const refund = await db.refund.create({
        data: {
          id: newId('ref'),
          organizationId: scope.organizationId,
          // Derived from the payment, not from the request. A refund belongs to
          // the same workspace as the money it returns; asking the caller would
          // let them place it somewhere else.
          workspaceId: payment.workspaceId,
          orderId: order.id,
          paymentId: payment.id,
          status: 'PROCESSED',
          amountMinor: input.amountMinor,
          currency: payment.currency,
          reason: input.reason ?? null,
          issuedByRunId: input.runId ?? null,
          idempotencyKey: input.idempotencyKey ?? null,
          processedAt: now,
        },
      })

      await db.transaction.create({
        data: {
          id: newId('tc'),
          organizationId: scope.organizationId,
          workspaceId: payment.workspaceId,
          paymentId: payment.id,
          type: 'REFUND',
          // Negative so the ledger sums to a net position.
          amountMinor: -input.amountMinor,
          currency: payment.currency,
          externalRef: refund.id,
          runId: input.runId ?? null,
          occurredAt: now,
        },
      })

      const refundedMinor = totals.refundedMinor + input.amountMinor
      const nextPaymentStatus = derivePaymentStatus({
        current: payment.status,
        capturedMinor: totals.capturedMinor,
        refundedMinor,
      })

      if (nextPaymentStatus !== payment.status) {
        await db.payment.update({ where: { id: payment.id }, data: { status: nextPaymentStatus } })
      }

      // The order only becomes REFUNDED once everything is back. A partial
      // refund leaves the order where it was, which is what a support agent
      // reading the list expects to see.
      if (refundedMinor >= totals.capturedMinor && order.status !== 'REFUNDED') {
        await db.order.update({ where: { id: order.id }, data: { status: 'REFUNDED' } })
      }

      // Money moving is the single most important thing this system audits.
      await appendAudit(db, {
        organizationId: scope.organizationId,
        workspaceId: payment.workspaceId,
        actorType: input.actor?.type ?? 'SYSTEM',
        actorId: input.actor?.id ?? null,
        action: 'refund.created',
        targetType: 'refund',
        targetId: refund.id,
        after: {
          paymentId: payment.id,
          orderId: order.id,
          amountMinor: input.amountMinor,
          reason: input.reason ?? null,
          requiresApproval: eligibility.requiresApproval,
        },
        requestId: input.requestId ?? null,
      })

      return { refund: toRefund(refund), replayed: false }
    })
  }

  async getOrThrow(scope: TenantScope, refundId: string) {
    const refund = await this.prisma.refund.findFirst({
      where: { id: refundId, ...tenantWhere(scope) },
    })
    if (!refund) throw new NotFoundError('Refund', refundId)
    return refund
  }

  /**
   * Voids a refund — the compensating action for `create_refund`.
   *
   * Compensation reverses the LEDGER rather than deleting the row. The refund
   * stays, marked VOIDED, and a positive reversing transaction restores the
   * balance. Deleting it would leave a customer statement that once showed a
   * refund and no longer explains where it went, which is worse than the
   * original mistake.
   *
   * Idempotent: voiding an already-voided refund reports what it found. A
   * compensation that fails when run twice is a compensation that cannot be
   * safely retried, and retrying is exactly what a failed run does (§3.3).
   */
  async void(
    scope: TenantScope,
    refundId: string,
    options: { reason?: string; actor?: ActorRef; requestId?: string; runId?: string } = {},
  ) {
    const refund = await this.getOrThrow(scope, refundId)

    if (refund.status === 'VOIDED') {
      return { refund: toRefund(refund), alreadyVoided: true }
    }

    const payment = await this.prisma.payment.findFirst({
      where: { id: refund.paymentId, ...tenantWhere(scope) },
    })
    if (!payment) throw new NotFoundError('Payment', refund.paymentId)

    const now = this.context.clock.now()

    return this.context.atomic(async (db) => {
      const voided = await db.refund.update({
        where: { id: refund.id },
        data: { status: 'VOIDED', reason: options.reason ?? refund.reason },
      })

      // Positive, to cancel out the negative REFUND entry.
      await db.transaction.create({
        data: {
          id: newId('tc'),
          organizationId: scope.organizationId,
          workspaceId: payment.workspaceId,
          paymentId: payment.id,
          type: 'ADJUSTMENT',
          amountMinor: refund.amountMinor,
          currency: refund.currency,
          externalRef: refund.id,
          runId: options.runId ?? null,
          metadata: { action: 'refund_voided', refundId: refund.id },
          occurredAt: now,
        },
      })

      const { capturedMinor, refundedMinor } = await ledgerTotals(db, scope, payment.id)

      const nextPaymentStatus = derivePaymentStatus({
        current: payment.status,
        capturedMinor,
        refundedMinor,
      })
      if (nextPaymentStatus !== payment.status) {
        await db.payment.update({ where: { id: payment.id }, data: { status: nextPaymentStatus } })
      }

      await appendAudit(db, {
        organizationId: scope.organizationId,
        workspaceId: payment.workspaceId,
        actorType: options.actor?.type ?? 'SYSTEM',
        actorId: options.actor?.id ?? null,
        action: 'refund.voided',
        targetType: 'refund',
        targetId: refund.id,
        before: { status: refund.status, amountMinor: refund.amountMinor },
        after: { status: 'VOIDED', reason: options.reason ?? null },
        requestId: options.requestId ?? null,
      })

      return { refund: toRefund(voided), alreadyVoided: false }
    })
  }

  private async load(scope: TenantScope, paymentId: string) {
    const payment = await this.prisma.payment.findFirst({
      where: { id: paymentId, ...tenantWhere(scope) },
    })
    if (!payment) throw new NotFoundError('Payment', paymentId)

    const order = await this.prisma.order.findFirst({
      where: { id: payment.orderId, ...tenantWhere(scope) },
    })
    if (!order) throw new ConflictError('Payment is not attached to a readable order.')

    return { order, payment, totals: await ledgerTotals(this.prisma, scope, paymentId) }
  }
}
