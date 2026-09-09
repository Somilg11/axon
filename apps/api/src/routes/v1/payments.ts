import type { FastifyPluginAsync } from 'fastify'
import { z } from 'zod'
import { paymentId, v1 } from '@axon/contracts'
import { pagination, parseParams, parseQuery } from './helpers.js'

const idParams = z.object({ id: paymentId })

export const paymentRoutes: FastifyPluginAsync = async (app) => {
  const service = app.axon.services.payments

  app.get('/payments', async (request) =>
    service.list(
      request.tenant,
      parseQuery(v1.payments.listPaymentsQuery, request),
      pagination(request),
    ),
  )

  app.get('/payments/:id', async (request) =>
    service.detail(request.tenant, parseParams(idParams, request).id),
  )

  app.get('/payments/:id/webhooks', async (request) =>
    service.listWebhooks(request.tenant, parseParams(idParams, request).id),
  )

  /**
   * Re-drives a failed provider webhook — the deterministic core of §23.1.
   *
   * Idempotent twice over: the `Idempotency-Key` plugin stops a duplicate
   * request from running at all, and the service itself treats an
   * already-delivered webhook as a no-op. Belt and braces, because the cost of
   * being wrong is confirming an order twice.
   *
   * The response carries `orderStatusBefore`/`After` so a caller can PROVE the
   * world changed. Phase 8's verification step compares exactly those fields
   * against `expected_state_after`.
   */
  app.post('/payments/:id/retry-webhook', { config: { idempotent: true } }, async (request) =>
    service.retryWebhook(request.tenant, parseParams(idParams, request).id),
  )
}
