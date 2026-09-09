import type { FastifyPluginAsync } from 'fastify'
import { z } from 'zod'
import { v1 } from '@axon/contracts'
import { customerId } from '@axon/contracts'
import { pagination, parseBody, parseParams, parseQuery } from './helpers.js'

const idParams = z.object({ id: customerId })

export const customerRoutes: FastifyPluginAsync = async (app) => {
  const service = app.axon.services.customers

  app.get('/customers', async (request) =>
    service.list(
      request.tenant,
      parseQuery(v1.customers.listCustomersQuery, request),
      pagination(request),
    ),
  )

  app.get('/customers/:id', async (request) =>
    service.detail(request.tenant, parseParams(idParams, request).id),
  )

  app.post('/customers', { config: { idempotent: true } }, async (request, reply) => {
    const customer = await service.create(
      request.tenant,
      parseBody(v1.customers.createCustomer, request),
    )
    return reply.status(201).send(customer)
  })
}
