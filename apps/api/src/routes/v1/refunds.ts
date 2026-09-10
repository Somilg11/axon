import type { FastifyPluginAsync } from 'fastify'
import { v1 } from '@axon/contracts'
import { pagination, parseBody, parseQuery, scoped } from './helpers.js'

export const refundRoutes: FastifyPluginAsync = async (app) => {
  const service = app.axon.services.refunds

  app.get(
    '/refunds',
    { config: { permission: 'refund:read' } },
    scoped(async (request) =>
      service.list(
        request.tenant,
        parseQuery(v1.refunds.listRefundsQuery, request),
        pagination(request),
      ),
    ),
  )

  /**
   * Eligibility as its own read-only endpoint.
   *
   * The approval card, the investigation agent, and the UI all need to know
   * whether a refund is possible *before* anyone commits to it. A caller that
   * can only discover eligibility by attempting the write will attempt the write.
   */
  app.get(
    '/refunds/eligibility',
    { config: { permission: 'refund:read' } },
    scoped(async (request) => {
      const query = parseQuery(v1.refunds.checkRefundEligibilityQuery, request)
      return service.checkEligibility(request.tenant, query.paymentId, query.amountMinor)
    }),
  )

  app.post(
    '/refunds',
    { config: { idempotent: true, permission: 'refund:write' } },
    scoped(async (request, reply) => {
      const body = parseBody(v1.refunds.createRefund, request)
      const payment = await app.axon.services.payments.getOrThrow(request.tenant, body.paymentId)

      request.authorizeResource('write', {
        type: 'refund',
        organizationId: request.tenant.organizationId,
        workspaceId: payment.workspaceId,
      })

      // A refund above the automatic cap is permissible but not autonomous, so
      // it additionally needs approval authority — and that authority is a
      // NUMBER, not a role. Phase 8 turns this into the approval inbox; today
      // it is a hard check so no one can issue what they could not approve.
      const eligibility = await service.checkEligibility(
        request.tenant,
        body.paymentId,
        body.amountMinor,
      )
      if (eligibility.requiresApproval) {
        request.authorizeResource(
          'approve',
          {
            type: 'refund',
            organizationId: request.tenant.organizationId,
            workspaceId: payment.workspaceId,
          },
          body.amountMinor,
        )
      }

      const result = await service.create(request.tenant, {
        paymentId: body.paymentId,
        amountMinor: body.amountMinor,
        ...(body.reason ? { reason: body.reason } : {}),
        actor: { type: request.auth.actorType, id: request.auth.actorId },
        ...(request.requestId ? { requestId: request.requestId } : {}),
      })
      return reply.status(201).send(result.refund)
    }),
  )
}
