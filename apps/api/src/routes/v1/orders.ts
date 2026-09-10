import type { FastifyPluginAsync } from 'fastify'
import { z } from 'zod'
import { orderId, v1 } from '@axon/contracts'
import { pagination, parseBody, parseParams, parseQuery, scoped } from './helpers.js'

const idParams = z.object({ id: orderId })

export const orderRoutes: FastifyPluginAsync = async (app) => {
  const service = app.axon.services.orders

  app.get(
    '/orders',
    { config: { permission: 'order:read' } },
    scoped(async (request) =>
      service.list(
        request.tenant,
        parseQuery(v1.orders.listOrdersQuery, request),
        pagination(request),
      ),
    ),
  )

  /**
   * Returns the order plus its money and fulfilment aggregates in one call.
   * That shape is what makes the reference scenario tractable: `status` says
   * PAYMENT_FAILED while `capturedMinor` says the money arrived, and the
   * contradiction is visible without three round trips to correlate.
   */
  app.get(
    '/orders/:id',
    { config: { permission: 'order:read' } },
    scoped(async (request) => {
      const order = await service.detail(request.tenant, parseParams(idParams, request).id)
      // Coarse capability was checked in the hook; this is the relation check,
      // which needs the loaded object to know which workspace it sits in.
      request.authorizeResource('read', {
        type: 'order',
        id: order.id,
        organizationId: request.tenant.organizationId,
        workspaceId: order.workspaceId,
      })
      return order
    }),
  )

  /**
   * PATCH, not PUT: this changes one field through a guarded transition, it
   * does not replace the resource. An illegal move returns 422 with the stable
   * rule id that rejected it.
   */
  app.patch(
    '/orders/:id/status',
    { config: { permission: 'order:write' } },
    scoped(async (request) => {
      const body = parseBody(v1.orders.updateOrderStatus, request)
      const id = parseParams(idParams, request).id

      const existing = await service.getOrThrow(request.tenant, id)
      request.authorizeResource('write', {
        type: 'order',
        id,
        organizationId: request.tenant.organizationId,
        workspaceId: existing.workspaceId,
      })

      return service.updateStatus(request.tenant, id, body.status, {
        ...(body.reason ? { reason: body.reason } : {}),
        actor: { type: request.auth.actorType, id: request.auth.actorId },
        ...(request.requestId ? { requestId: request.requestId } : {}),
      })
    }),
  )
}
