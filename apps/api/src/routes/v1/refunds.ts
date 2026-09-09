import type { FastifyPluginAsync } from 'fastify'
import { v1 } from '@axon/contracts'
import { pagination, parseBody, parseQuery } from './helpers.js'

export const refundRoutes: FastifyPluginAsync = async (app) => {
  const service = app.axon.services.refunds

  app.get('/refunds', async (request) =>
    service.list(
      request.tenant,
      parseQuery(v1.refunds.listRefundsQuery, request),
      pagination(request),
    ),
  )

  /**
   * Eligibility as its own read-only endpoint.
   *
   * The approval card, the investigation agent, and the UI all need to know
   * whether a refund is possible *before* anyone commits to it. A caller that
   * can only discover eligibility by attempting the write will, eventually,
   * attempt the write.
   */
  app.get('/refunds/eligibility', async (request) => {
    const query = parseQuery(v1.refunds.checkRefundEligibilityQuery, request)
    return service.checkEligibility(request.tenant, query.paymentId, query.amountMinor)
  })

  app.post('/refunds', { config: { idempotent: true } }, async (request, reply) => {
    const body = parseBody(v1.refunds.createRefund, request)
    const result = await service.create(request.tenant, {
      paymentId: body.paymentId,
      amountMinor: body.amountMinor,
      ...(body.reason ? { reason: body.reason } : {}),
    })
    return reply.status(201).send(result.refund)
  })
}
