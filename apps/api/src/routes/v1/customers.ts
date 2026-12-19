import type { FastifyPluginAsync } from 'fastify'
import { z } from 'zod'
import { customerId, v1 } from '@axon/contracts'
import { pagination, parseBody, parseParams, parseQuery, scoped } from './helpers.js'

const idParams = z.object({ id: customerId })

export const customerRoutes: FastifyPluginAsync = async (app) => {
  const service = app.axon.services.customers

  app.get(
    '/customers',
    { config: { permission: 'customer:read' } },
    scoped(async (request) =>
      service.list(
        request.tenant,
        parseQuery(v1.customers.listCustomersQuery, request),
        pagination(request),
      ),
    ),
  )

  /**
   * `?unmask=true` returns the unredacted email.
   *
   * Gated on the `pii_access` attribute rather than on a role, and every use
   * writes an audit record naming the field and the reason (§9.3). The default
   * is masked for everyone — the safe direction to be wrong in.
   */
  app.get(
    '/customers/:id',
    { config: { permission: 'customer:read' } },
    scoped(async (request) => {
      const { unmask } = z
        .object({ unmask: z.coerce.boolean().default(false) })
        .parse(request.query)

      const id = parseParams(idParams, request).id

      if (unmask) {
        // The customer is loaded FIRST so the relation check knows which
        // workspace the row is in. Authorizing against an organization-only
        // reference would refuse every workspace-scoped grant, because such a
        // grant reaches a workspace and the reference names none.
        const customer = await service.getOrThrow(request.tenant, id)
        const resource = {
          organizationId: request.tenant.organizationId,
          workspaceId: customer.workspaceId,
        }
        request.authorizeResource('read', { type: 'customer', id, ...resource })
        request.authorizeResource('read', { type: 'pii', id, ...resource })
      }

      return service.detail(request.tenant, id, {
        unmaskPii: unmask,
        ...(unmask
          ? {
              actor: { type: request.auth.actorType, id: request.auth.actorId },
              ...(request.requestId ? { requestId: request.requestId } : {}),
            }
          : {}),
      })
    }),
  )

  app.post(
    '/customers',
    { config: { idempotent: true, permission: 'customer:write' } },
    scoped(async (request, reply) => {
      const customer = await service.create(
        request.tenant,
        parseBody(v1.customers.createCustomer, request),
      )
      return reply.status(201).send(customer)
    }),
  )
}
