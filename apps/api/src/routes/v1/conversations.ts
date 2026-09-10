import type { FastifyPluginAsync } from 'fastify'
import { z } from 'zod'
import { conversationId, v1 } from '@axon/contracts'
import { pagination, parseBody, parseParams, parseQuery, scoped } from './helpers.js'

const idParams = z.object({ id: conversationId })

export const conversationRoutes: FastifyPluginAsync = async (app) => {
  const service = app.axon.services.conversations

  app.get(
    '/conversations',
    { config: { permission: 'conversation:read' } },
    scoped(async (request) =>
      service.list(
        request.tenant,
        parseQuery(v1.conversations.listConversationsQuery, request),
        pagination(request),
      ),
    ),
  )

  app.get(
    '/conversations/:id',
    { config: { permission: 'conversation:read' } },
    scoped(async (request) => {
      const conversation = await service.getOrThrow(
        request.tenant,
        parseParams(idParams, request).id,
      )

      // The relation check that queue scoping exists for: a member scoped to
      // one queue cannot read a ticket sitting in another.
      request.authorizeResource('read', {
        type: 'conversation',
        id: conversation.id,
        organizationId: request.tenant.organizationId,
        workspaceId: conversation.workspaceId,
        queueId: conversation.queueId,
        assigneeId: conversation.assigneeId,
      })

      return service.detail(request.tenant, conversation.id)
    }),
  )

  app.post(
    '/conversations',
    { config: { idempotent: true, permission: 'conversation:write' } },
    scoped(async (request, reply) => {
      const created = await service.create(
        request.tenant,
        parseBody(v1.conversations.createConversation, request),
      )
      return reply.status(201).send(created)
    }),
  )

  app.post(
    '/conversations/:id/messages',
    { config: { permission: 'message:write' } },
    scoped(async (request, reply) => {
      const id = parseParams(idParams, request).id
      const conversation = await service.getOrThrow(request.tenant, id)

      request.authorizeResource('write', {
        type: 'conversation',
        id,
        organizationId: request.tenant.organizationId,
        workspaceId: conversation.workspaceId,
        queueId: conversation.queueId,
        assigneeId: conversation.assigneeId,
      })

      const message = await service.addMessage(
        request.tenant,
        id,
        parseBody(v1.conversations.createMessage, request),
      )
      return reply.status(201).send(message)
    }),
  )

  app.patch(
    '/conversations/:id/status',
    { config: { permission: 'conversation:write' } },
    scoped(async (request) => {
      const id = parseParams(idParams, request).id
      const conversation = await service.getOrThrow(request.tenant, id)

      request.authorizeResource('write', {
        type: 'conversation',
        id,
        organizationId: request.tenant.organizationId,
        workspaceId: conversation.workspaceId,
        queueId: conversation.queueId,
        assigneeId: conversation.assigneeId,
      })

      const body = parseBody(v1.conversations.updateConversationStatus, request)
      return service.updateStatus(request.tenant, id, body.status, {
        actor: { type: request.auth.actorType, id: request.auth.actorId },
        ...(request.requestId ? { requestId: request.requestId } : {}),
      })
    }),
  )
}
