/**
 * The MCP Gateway's HTTP surface.
 *
 * Two callers, one pipeline:
 *
 *   · The orchestrator (Phase 9) calls `ToolGateway` **in process**. No HTTP,
 *     no serialization, no second network hop inside a run.
 *   · Everything else — the Developer Hub's MCP console, an external MCP
 *     client, a human debugging a tool — comes through here.
 *
 * The HTTP layer does authentication and nothing else. Every decision that
 * matters (authorization, validation, constraints, policy, limits, idempotency,
 * redaction, audit) lives in the pipeline, so the two callers cannot diverge.
 * A rule enforced at this layer would be a rule the orchestrator does not have.
 */
import helmet from '@fastify/helmet'
import underPressure from '@fastify/under-pressure'
import Fastify from 'fastify'
import { z } from 'zod'
import { UnauthenticatedError, ValidationError, newRequestId, toAppError } from '@axon/core'
import { hashToken, parseApiKeyEnvironment } from '@axon/crypto'
import { withApiKeyScope, withTenant, type PrismaClient, type TenantScope } from '@axon/db'
import {
  metricsText,
  registry as metricsRegistry,
  runWithContext,
  type Logger,
} from '@axon/telemetry'
import { AGENT_ROLES, type AgentRole, type ToolGateway } from '@axon/tools'
import type { GatewayEnv } from './env.js'

export interface GatewayServices {
  env: GatewayEnv
  prisma: PrismaClient
  gateway: ToolGateway
}

interface Caller {
  scope: TenantScope
  role: AgentRole
  actor: { type: 'API_KEY'; id: string }
}

const callBody = z
  .object({
    arguments: z.unknown().default({}),
    /** Present when the call belongs to an agent run. */
    run_id: z.string().optional(),
    step_id: z.string().optional(),
  })
  .strict()

export async function buildGatewayServer(services: GatewayServices, logger: Logger) {
  const app = Fastify({
    loggerInstance: logger,
    genReqId: () => '',
    disableRequestLogging: true,
    trustProxy: true,
    // Tool arguments are small by design. A large body here is either a mistake
    // or an attempt to move data through the boundary.
    bodyLimit: 128 * 1024,
  })

  app.decorate('services', services)

  // Same contract as the API: RFC 9457, and a 5xx never echoes its message.
  app.setErrorHandler((error: unknown, request, reply) => {
    const appError = toAppError(error)
    if (appError.status >= 500) request.log.error({ err: appError }, 'gateway request failed')
    else request.log.warn({ err: appError }, 'gateway request rejected')

    void reply
      .status(appError.status)
      .type('application/problem+json')
      .send(appError.toProblem((request as { requestId?: string }).requestId))
  })

  await app.register(helmet, { contentSecurityPolicy: false })
  await app.register(underPressure, { maxEventLoopDelay: 1_000, retryAfter: 5 })

  app.addHook('onRequest', (request, reply, done) => {
    const inbound = request.headers['x-request-id']
    const requestId = (Array.isArray(inbound) ? inbound[0] : inbound) || newRequestId()
    ;(request as { requestId?: string }).requestId = requestId
    reply.header('x-request-id', requestId)
    runWithContext({ requestId }, done)
  })

  app.get('/health/live', { config: { public: true } }, async () => ({ status: 'ok' }))

  app.get('/health/ready', { config: { public: true } }, async (_request, reply) => {
    try {
      await services.prisma.$queryRaw`SELECT 1`
      return { status: 'ok', service: 'mcp-gateway', version: services.env.SERVICE_VERSION }
    } catch {
      return reply.status(503).send({ status: 'down' })
    }
  })

  app.get('/metrics', { config: { public: true } }, async (_request, reply) => {
    reply.type(metricsRegistry.contentType)
    return metricsText()
  })

  /**
   * Resolves the caller from an API key.
   *
   * The agent role is bound to the KEY, not supplied by the request. A caller
   * that could name its own role could name `resolution_agent` and reach every
   * write tool — which is the whole boundary, handed away in a header.
   */
  async function authenticate(request: { headers: Record<string, unknown> }): Promise<Caller> {
    const header = request.headers.authorization
    const token = typeof header === 'string' ? header.replace(/^Bearer\s+/i, '') : null
    if (!token || !parseApiKeyEnvironment(token)) {
      throw new UnauthenticatedError('An API key is required.')
    }

    const tokenHash = hashToken(token)
    const key = await withApiKeyScope(services.prisma, tokenHash, (db) =>
      db.apiKey.findUnique({
        where: { tokenHash },
        select: {
          id: true,
          organizationId: true,
          workspaceId: true,
          scopes: true,
          revokedAt: true,
          expiresAt: true,
        },
      }),
    )

    const now = new Date()
    if (!key || key.revokedAt || (key.expiresAt && key.expiresAt <= now)) {
      throw new UnauthenticatedError('An API key is required.')
    }

    // `agent:<role>` in the key's scopes, or human_operator. An unrecognised
    // role is rejected rather than defaulted, because defaulting upward is how
    // a typo becomes an escalation.
    const declared = key.scopes.find((scope) => scope.startsWith('agent:'))?.slice('agent:'.length)
    if (declared && !AGENT_ROLES.includes(declared as AgentRole)) {
      throw new ValidationError(`Unknown agent role "${declared}" on this API key.`)
    }

    return {
      scope: { organizationId: key.organizationId, workspaceId: key.workspaceId },
      role: (declared as AgentRole) ?? 'human_operator',
      actor: { type: 'API_KEY', id: key.id },
    }
  }

  /** What this caller may call — the same list a model would be shown. */
  app.get('/v1/tools', async (request) => {
    const caller = await authenticate(request)
    return {
      role: caller.role,
      tools: services.gateway.describeTools(caller.role).map((tool) => ({
        name: tool.name,
        version: tool.version,
        description: tool.description,
        riskClass: tool.riskClass,
      })),
    }
  })

  app.post('/v1/tools/:name/call', async (request, reply) => {
    const caller = await authenticate(request)
    const { name } = z.object({ name: z.string() }).parse(request.params)
    const body = callBody.parse(request.body ?? {})

    const outcome = await services.gateway.call({
      tool: name,
      args: body.arguments,
      role: caller.role,
      scope: caller.scope,
      actor: caller.actor,
      ...(body.run_id ? { runId: body.run_id } : {}),
      ...(body.step_id ? { stepId: body.step_id } : {}),
      ...((request as { requestId?: string }).requestId
        ? { requestId: (request as { requestId?: string }).requestId! }
        : {}),
    })

    // A denial is a 200 with a denial body, not an HTTP error.
    //
    // Being refused is an ordinary, expected outcome for an agent — it is data
    // the run records and reasons about (§4.1), not an exception. Mapping it to
    // 4xx would make every policy decision look like a transport failure in the
    // metrics, and invite clients to retry it.
    if (outcome.status === 'denied') {
      return reply.status(200).send({
        status: 'denied',
        reason: outcome.reason,
        message: outcome.message,
        toolCallId: outcome.toolCallId,
        requiresApproval: outcome.requiresApproval ?? false,
      })
    }

    return reply.status(200).send({
      status: 'ok',
      result: outcome.result,
      toolCallId: outcome.toolCallId,
      replayed: outcome.replayed,
      latencyMs: outcome.latencyMs,
    })
  })

  /** Read a tool call back, for the Developer Hub's request log (§9.12). */
  app.get('/v1/tool-calls/:id', async (request) => {
    const caller = await authenticate(request)
    const { id } = z.object({ id: z.string() }).parse(request.params)

    return withTenant(services.prisma, caller.scope, (db) =>
      db.toolCall.findFirst({ where: { id } }),
    )
  })

  return app
}

declare module 'fastify' {
  interface FastifyInstance {
    services: GatewayServices
  }
  interface FastifyContextConfig {
    public?: boolean
  }
}
