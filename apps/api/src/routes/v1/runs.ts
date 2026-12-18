import { conversationVisibility } from '@axon/services'
import { attempts, demoAttempt } from '../../services/demo.js'
import { Readable } from 'node:stream'
import { setTimeout } from 'node:timers/promises'
import { z } from 'zod'
import type { FastifyPluginAsync, FastifyRequest } from 'fastify'
import { ConfigurationError, NotFoundError } from '@axon/core'
import { appendAudit, currentClient, tenantWhere, withTenant } from '@axon/db'
import { v1 } from '@axon/contracts'
import { ShadowRunCoordinator } from '../../services/shadow-run.js'
import { pagination, parseBody, parseParams, parseQuery, scoped } from './helpers.js'

const idParams = z.object({ id: z.string().regex(/^run_[0-9A-HJKMNP-TV-Z]{26}$/) })

/** Short database transactions around durable replay; an SSE connection never holds a pooled connection. */
export const runRoutes: FastifyPluginAsync = async (app) => {
  const coordinator = new ShadowRunCoordinator(app, app.axon.agentModel)
  const runs = coordinator.runs
  app.addHook('onClose', async () => coordinator.drain())

  async function authorizeRun(request: FastifyRequest, id: string) {
    const run = await runs.get(request.tenant, id)
    const conversation = await app.axon.services.conversations.getOrThrow(
      request.tenant,
      run.conversationId,
    )
    const resource = {
      id,
      organizationId: request.tenant.organizationId,
      workspaceId: run.workspaceId,
      queueId: conversation.queueId,
      assigneeId: conversation.assigneeId,
    }
    request.authorizeResource('read', { ...resource, type: 'conversation' })
    request.authorizeResource('read', { ...resource, type: 'run' })
    return run
  }

  app.get(
    '/agent-capabilities',
    { config: { permission: 'run:read' } },
    scoped(async (request) => {
      const ids = [...attempts.keys()].filter((id) => demoAttempt(request.tenant, id))
      const visible = ids.length
        ? await currentClient(app.axon.prisma).conversation.findMany({
            where: {
              ...tenantWhere(request.tenant),
              ...conversationVisibility(request.auth.principal),
              id: { in: ids },
            },
            select: { id: true },
          })
        : []
      return {
        fixtures: ids
          .filter((id) => visible.some((row) => row.id === id))
          .map((id) => ({ id, ...attempts.get(id) })),
        configured: coordinator.configured(),
        autonomyLevel: 0,
        modes: ['demo', 'triage', 'investigation', 'knowledge'],
      }
    }),
  )
  app.get(
    '/workspaces',
    { config: { permission: 'workspace:read' } },
    scoped(async (request) => {
      const grants = request.auth.principal.memberships
      return {
        data: await currentClient(app.axon.prisma).workspace.findMany({
          where: {
            organizationId: request.tenant.organizationId,
            ...(grants.some((grant) => !grant.workspaceId)
              ? {}
              : {
                  id: {
                    in: grants.flatMap((grant) => (grant.workspaceId ? [grant.workspaceId] : [])),
                  },
                }),
          },
          select: { id: true, name: true },
          orderBy: { name: 'asc' },
        }),
      }
    }),
  )
  app.get(
    '/dashboard',
    { config: { permission: 'conversation:read' } },
    scoped(async (request) => runs.dashboard(request.tenant, request.auth.principal)),
  )
  app.get(
    '/tickets',
    { config: { permission: 'conversation:read' } },
    scoped(async (request) =>
      runs.tickets(
        request.tenant,
        request.auth.principal,
        parseQuery(v1.runs.ticketFilters, request),
        pagination(request),
      ),
    ),
  )
  app.get(
    '/runs',
    { config: { permission: 'run:read' } },
    scoped(async (request) =>
      runs.list(
        request.tenant,
        request.auth.principal,
        parseQuery(v1.runs.runFilters, request),
        pagination(request),
      ),
    ),
  )
  app.get(
    '/runs/:id',
    { config: { permission: 'run:read' } },
    scoped(async (request) => {
      const { id } = parseParams(idParams, request)
      await authorizeRun(request, id)
      return runs.detail(request.tenant, id)
    }),
  )
  app.post('/runs', { config: { permission: 'run:execute' } }, async (request, reply) => {
    const input = parseBody(v1.runs.createRun, request)
    const fixture =
      input.mode === 'investigation' && demoAttempt(request.tenant, input.conversationId)
    if (!fixture && !['demo', 'knowledge'].includes(input.mode) && !coordinator.configured())
      throw new ConfigurationError(
        'Configure an LLM provider in .env before running agents. Demo traces work without a provider.',
      )
    const run = await withTenant(app.axon.prisma, request.tenant, async () => {
      const conversation = await app.axon.services.conversations.getOrThrow(
        request.tenant,
        input.conversationId,
      )
      const resource = {
        organizationId: request.tenant.organizationId,
        workspaceId: conversation.workspaceId,
        queueId: conversation.queueId,
        assigneeId: conversation.assigneeId,
      }
      request.authorizeResource('read', { ...resource, type: 'conversation' })
      request.authorizeResource('execute', { ...resource, type: 'run' })
      if (fixture || input.mode === 'knowledge')
        request.authorizeResource('read', {
          type: 'knowledge',
          id: conversation.workspaceId,
          organizationId: request.tenant.organizationId,
          workspaceId: conversation.workspaceId,
        })
      const created = await runs.create(request.tenant, input.conversationId, input.mode, {
        actor: { type: request.auth.actorType, id: request.auth.actorId },
        requestId: request.requestId,
      })
      const lookup = fixture
        ? {
            query:
              'Payment webhook recovery when a captured payment leaves the order in PAYMENT_FAILED',
            asOf: conversation.openedAt.toISOString(),
            jurisdiction: 'IN',
            productLine: 'store',
            limit: 5,
          }
        : input.knowledge
      if (lookup) {
        const step = await runs.startStep(request.tenant, created.id, 'KNOWLEDGE_REQUEST', lookup)
        await runs.finishStep(request.tenant, step.id, {
          accepted: true,
          metadataSource: fixture ? 'fixture · ticket opened' : 'operator',
          autonomyLevel: 0,
        })
      }
      return created
    })
    // The create transaction has committed before the worker can see its run.
    coordinator.launch(
      { ...request.tenant, workspaceId: run.workspaceId },
      run.id,
      request.auth.principal,
    )
    return reply.status(202).send(run)
  })
  app.post(
    '/conversations/:id/unmask',
    { config: { permission: 'pii:read' } },
    scoped(async (request) => {
      const { id } = z.object({ id: z.string() }).parse(request.params)
      const input = parseBody(v1.runs.unmaskMessage, request)
      const conversation = await app.axon.services.conversations.getOrThrow(request.tenant, id)
      const resource = {
        organizationId: request.tenant.organizationId,
        workspaceId: conversation.workspaceId,
        queueId: conversation.queueId,
        assigneeId: conversation.assigneeId,
      }
      request.authorizeResource('read', { ...resource, type: 'conversation' })
      request.authorizeResource('read', { ...resource, type: 'pii' })
      const db = currentClient(app.axon.prisma)
      const message = await db.message.findFirst({
        where: { ...tenantWhere(request.tenant), id: input.messageId, conversationId: id },
      })
      if (!message) throw new NotFoundError('Message', input.messageId)
      await appendAudit(db, {
        ...request.tenant,
        actorType: request.auth.actorType,
        actorId: request.auth.actorId,
        action: 'pii.unmasked',
        targetType: 'message',
        targetId: message.id,
        after: { field: 'body', reason: input.reason },
        requestId: request.requestId,
      })
      return { messageId: message.id, field: 'body', body: message.body }
    }),
  )

  app.get('/runs/:id/events', { config: { permission: 'run:read' } }, async (request, reply) => {
    const { id } = parseParams(idParams, request)
    const query = z
      .object({ after: z.coerce.number().int().min(0).default(0) })
      .parse(request.query)
    const header = request.headers['last-event-id']
    const after = header === undefined ? query.after : z.coerce.number().int().min(0).parse(header)
    await withTenant(app.axon.prisma, request.tenant, () => authorizeRun(request, id))
    const controller = new AbortController()
    reply.raw.on('close', () => controller.abort())
    async function* stream() {
      let cursor = after
      const deadline = Date.now() + 25_000
      while (!controller.signal.aborted && Date.now() < deadline) {
        const detail = await withTenant(app.axon.prisma, request.tenant, async () => {
          await authorizeRun(request, id)
          return runs.detail(request.tenant, id)
        })
        for (const step of detail.steps.filter((step) => step.sequence > cursor)) {
          if (step.status === 'STARTED') break
          cursor = step.sequence
          yield `id: ${step.sequence}\nevent: step\ndata: ${JSON.stringify(step)}\n\n`
        }
        if (detail.status !== 'RUNNING') {
          yield `event: done\ndata: ${JSON.stringify({ status: detail.status })}\n\n`
          return
        }
        yield ': heartbeat\n\n'
        await setTimeout(750, undefined, { signal: controller.signal }).catch(() => undefined)
      }
    }
    return reply
      .header('content-type', 'text/event-stream')
      .header('cache-control', 'no-store')
      .header('x-accel-buffering', 'no')
      .send(Readable.from(stream()))
  })
}
