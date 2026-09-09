import type { FastifyPluginAsync } from 'fastify'
import { z } from 'zod'
import { orderId, v1 } from '@axon/contracts'
import { pagination, parseBody, parseParams, parseQuery } from './helpers.js'

const idParams = z.object({ id: orderId })

export const orderRoutes: FastifyPluginAsync = async (app) => {
  const service = app.axon.services.orders

  app.get('/orders', async (request) =>
    service.list(
      request.tenant,
      parseQuery(v1.orders.listOrdersQuery, request),
      pagination(request),
    ),
  )

  /**
   * Returns the order plus its money and fulfilment aggregates in one call.
   * That shape is what makes the reference scenario tractable: `status` says
   * PAYMENT_FAILED while `capturedMinor` says the money arrived, and the
   * contradiction is visible without three round trips to correlate.
   */
  app.get('/orders/:id', async (request) =>
    service.detail(request.tenant, parseParams(idParams, request).id),
  )

  /**
   * PATCH, not PUT: this changes one field through a guarded transition, it
   * does not replace the resource. An illegal move returns 422 with the stable
   * rule id that rejected it.
   */
  app.patch('/orders/:id/status', async (request) => {
    const body = parseBody(v1.orders.updateOrderStatus, request)
    return service.updateStatus(request.tenant, parseParams(idParams, request).id, body.status, {
      ...(body.reason ? { reason: body.reason } : {}),
    })
  })
}
