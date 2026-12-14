import { z } from 'zod'
import type { FastifyPluginAsync, FastifyRequest } from 'fastify'
import { v1 } from '@axon/contracts'
import { withTenant } from '@axon/db'
import { requireWorkspace } from '@axon/services'
import { parseBody, scoped } from './helpers.js'

/** Model inference runs between short tenant transactions. Fine-grained workspace checks precede all model work. */
export const knowledgeRoutes: FastifyPluginAsync = async (app) => {
  const service = app.axon.services.knowledge
  function authorize(request: FastifyRequest, action: 'read' | 'write') {
    const workspaceId = requireWorkspace(request.tenant)
    request.authorizeResource(action, {
      type: 'knowledge',
      id: workspaceId,
      organizationId: request.tenant.organizationId,
      workspaceId,
    })
  }
  app.get(
    '/knowledge',
    { config: { permission: 'knowledge:read' } },
    scoped(async (request) => {
      authorize(request, 'read')
      return service.list(request.tenant)
    }),
  )
  app.post(
    '/knowledge',
    { config: { permission: 'knowledge:write', idempotent: true } },
    async (request, reply) => {
      authorize(request, 'write')
      const prepared = await service.prepare(parseBody(v1.knowledge.ingestDocument, request))
      const document = await withTenant(app.axon.prisma, request.tenant, () =>
        service.publish(request.tenant, prepared, {
          type: request.auth.actorType,
          id: request.auth.actorId,
        }),
      )
      return reply.status(201).send(document)
    },
  )
  app.post(
    '/knowledge/:id/transitions',
    { config: { permission: 'knowledge:write', idempotent: true } },
    scoped(async (request) => {
      authorize(request, 'write')
      const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
      return service.transition(
        request.tenant,
        id,
        parseBody(v1.knowledge.transitionDocument, request),
        {
          type: request.auth.actorType,
          id: request.auth.actorId,
        },
      )
    }),
  )
  app.get(
    '/knowledge/:id',
    { config: { permission: 'knowledge:read' } },
    scoped(async (request) => {
      authorize(request, 'read')
      const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
      return service.review(request.tenant, id)
    }),
  )
  app.post('/knowledge/search', { config: { permission: 'knowledge:read' } }, async (request) => {
    authorize(request, 'read')
    const input = parseBody(v1.knowledge.searchKnowledge, request)
    const embedded = await service.embedQuery(input)
    const candidates = await withTenant(app.axon.prisma, request.tenant, () =>
      service.candidates(request.tenant, input, embedded),
    )
    const ranked = await service.rank(embedded.query, candidates)
    return withTenant(app.axon.prisma, request.tenant, () =>
      service.result(request.tenant, input, ranked),
    )
  })
}
