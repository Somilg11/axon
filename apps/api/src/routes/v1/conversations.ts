import type { FastifyPluginAsync } from 'fastify'
import { z } from 'zod'
import { conversationId, v1 } from '@axon/contracts'
import { pagination, parseBody, parseParams, parseQuery } from './helpers.js'

const idParams = z.object({ id: conversationId })

export const conversationRoutes: FastifyPluginAsync = async (app) => {
  const service = app.axon.services.conversations

  app.get('/conversations', async (request) =>
    service.list(
      request.tenant,
      parseQuery(v1.conversations.listConversationsQuery, request),
      pagination(request),
    ),
  )

  app.get('/conversations/:id', async (request) =>
    service.detail(request.tenant, parseParams(idParams, request).id),
  )

  app.post('/conversations', { config: { idempotent: true } }, async (request, reply) => {
    const created = await service.create(
      request.tenant,
      parseBody(v1.conversations.createConversation, request),
    )
    return reply.status(201).send(created)
  })

  app.post('/conversations/:id/messages', async (request, reply) => {
    const message = await service.addMessage(
      request.tenant,
      parseParams(idParams, request).id,
      parseBody(v1.conversations.createMessage, request),
    )
    return reply.status(201).send(message)
  })

  app.patch('/conversations/:id/status', async (request) => {
    const body = parseBody(v1.conversations.updateConversationStatus, request)
    return service.updateStatus(request.tenant, parseParams(idParams, request).id, body.status)
  })
}
