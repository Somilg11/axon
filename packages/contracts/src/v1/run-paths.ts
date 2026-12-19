import * as bots from './bots.js'
import type { OpenAPIRegistry } from '@asteasolutions/zod-to-openapi'
import { z } from 'zod'
import { cursorPaginationQuery, paginated, problemDetails } from '../common/primitives.js'
import * as runs from './run.js'
import { profile, registerAccount } from './auth.js'

const json = (schema: z.ZodTypeAny) => ({ 'application/json': { schema } })
const errors = Object.fromEntries(
  [400, 401, 403, 404, 409, 429, 503].map((code) => [
    code,
    {
      description: `Request failed (${code})`,
      content: { 'application/problem+json': { schema: problemDetails } },
    },
  ]),
)
const security = [{ SessionBearer: [] }]
const id = z.object({ id: z.string() })

/** Public console contracts include replay and failure shapes; streaming is authenticated like every read. */
export function registerRunPaths(registry: OpenAPIRegistry) {
  registry.registerComponent('securitySchemes', 'SessionBearer', { type: 'http', scheme: 'bearer' })
  registry.registerComponent('securitySchemes', 'BotBearer', { type: 'http', scheme: 'bearer' })
  for (const [method, path, input, output] of [
    ['get', '/bots', null, z.object({ data: z.array(bots.bot) })],
    ['post', '/bots', bots.setup, bots.bot],
    ['post', '/bots/{id}', bots.setup, bots.bot],
    ['post', '/bots/{id}/key', bots.keyAction, bots.keyResult],
    ['post', '/bots/{id}/test', bots.message, bots.result],
    ['get', '/bots/usage', null, bots.usage],
    ['get', '/bots/overview', null, bots.overview],
    ['get', '/bots/activity', null, bots.activity],
    ['get', '/bots/{id}/report', null, bots.report],
    ['get', '/bots/{id}/analytics', null, bots.analytics],
    ['post', '/chat', bots.chat, bots.result],
  ] as const)
    registry.registerPath({
      method,
      path,
      tags: ['Bots'],
      security: path === '/chat' ? [{ BotBearer: [] }] : security,
      request: {
        ...(path.includes('{id}') ? { params: id } : {}),
        ...(path.endsWith('/overview') ? { query: bots.overviewQuery } : {}),
        ...(path.endsWith('/analytics') ? { query: bots.analyticsQuery } : {}),
        ...(path.endsWith('/activity') ? { query: bots.activityQuery } : {}),
        ...(path.endsWith('/report') ? { query: bots.reportQuery } : {}),
        ...(path.endsWith('/usage') ? { query: bots.days } : {}),
        ...(input ? { body: { required: true, content: json(input) } } : {}),
      },
      responses: { ...errors, 200: { description: 'Success', content: json(output) } },
    })
  registry.registerPath({
    method: 'get',
    path: '/auth/profile',
    tags: ['Authentication'],
    security,
    summary: 'Signed-in user identity, without credentials or customer records',
    responses: { ...errors, 200: { description: 'Own profile', content: json(profile) } },
  })
  registry.registerPath({
    method: 'post',
    path: '/auth/register',
    tags: ['Authentication'],
    summary: 'Create a new isolated workspace and owner account',
    description:
      'Creates production and sandbox workspaces, a wrapped tenant data key, an L0 organization, and a session atomically. Never joins an existing organization. Five attempts per minute.',
    request: { body: { content: json(registerAccount) } },
    responses: {
      ...errors,
      201: {
        description: 'Created',
        content: json(
          z.object({
            status: z.literal('authenticated'),
            token: z.string(),
            sessionId: z.string(),
            organizationId: z.string(),
          }),
        ),
      },
    },
  })
  registry.registerPath({
    method: 'get',
    path: '/workspaces',
    tags: ['Workspace'],
    summary: 'Workspaces reachable by the authenticated principal',
    security,
    responses: {
      ...errors,
      200: {
        description: 'Workspace list',
        content: json(z.object({ data: z.array(z.object({ id: z.string(), name: z.string() })) })),
      },
    },
  })
  registry.registerPath({
    method: 'get',
    path: '/dashboard',
    tags: ['Workspace'],
    summary: 'Authorized queue and shadow-run aggregates',
    security,
    responses: { ...errors, 200: { description: 'Dashboard', content: json(runs.dashboard) } },
  })
  registry.registerPath({
    method: 'get',
    path: '/agent-capabilities',
    tags: ['Runs'],
    summary: 'Provider availability and shadow-mode capabilities',
    security,
    responses: {
      ...errors,
      200: {
        description: 'Capabilities',
        content: json(
          z.object({
            configured: z.boolean(),
            fixtures: z.array(z.object({ id: z.string(), order: z.string(), payment: z.string() })),
            autonomyLevel: z.literal(0),
            modes: z.array(z.string()),
          }),
        ),
      },
    },
  })
  registry.registerPath({
    method: 'get',
    path: '/tickets',
    tags: ['Conversations'],
    summary: 'Cursor-paginated operator queue with scoped filters',
    security,
    request: { query: runs.ticketFilters.merge(cursorPaginationQuery) },
    responses: {
      ...errors,
      200: { description: 'Tickets', content: json(paginated(runs.ticket)) },
    },
  })
  registry.registerPath({
    method: 'get',
    path: '/runs',
    tags: ['Runs'],
    summary: 'Cursor-paginated authorized runs',
    security,
    request: { query: runs.runFilters.merge(cursorPaginationQuery) },
    responses: { ...errors, 200: { description: 'Runs', content: json(paginated(runs.run)) } },
  })
  registry.registerPath({
    method: 'post',
    path: '/runs',
    tags: ['Runs'],
    summary: 'Start a shadow triage, investigation, extractive knowledge trace, or synthetic demo',
    security,
    description:
      'Runs at L0 only. The demo uses labelled synthetic events. Triage and investigation require a configured provider. Knowledge requires an explicit knowledge search object with operator-supplied policy context; it uses local retrieval models and complete verbatim excerpts, without an LLM call. Other modes reject knowledge input. This stage uses an in-process worker; crash recovery arrives in Phase 9.',
    request: { body: { content: json(runs.createRun) } },
    responses: { ...errors, 202: { description: 'Accepted', content: json(runs.run) } },
  })
  registry.registerPath({
    method: 'get',
    path: '/runs/{id}',
    tags: ['Runs'],
    summary: 'Permanent redacted trace and evidence replay',
    security,
    request: { params: id },
    responses: { ...errors, 200: { description: 'Run', content: json(runs.runDetail) } },
  })
  registry.registerPath({
    method: 'get',
    path: '/runs/{id}/events',
    tags: ['Runs'],
    summary: 'Authenticated SSE with durable sequence backfill',
    security,
    description:
      'Pass Last-Event-ID or after to resume. step events carry a RunStep and sequence id. done carries the final status. Connections rotate after 25 seconds and reauthenticate on reconnect.',
    request: {
      params: id,
      query: z.object({ after: z.coerce.number().int().min(0).optional() }),
      headers: z.object({ 'last-event-id': z.string().optional() }),
    },
    responses: {
      ...errors,
      200: { description: 'SSE stream', content: { 'text/event-stream': { schema: z.string() } } },
    },
  })
  registry.registerPath({
    method: 'post',
    path: '/conversations/{id}/unmask',
    tags: ['Conversations'],
    summary: 'Audited access to one original message',
    security,
    description:
      'Requires both conversation access and pii:read with piiAccess=true. The same transaction records the message id, field, reason, and actor.',
    request: { params: id, body: { content: json(runs.unmaskMessage) } },
    responses: {
      ...errors,
      200: {
        description: 'Original message',
        content: json(
          z.object({ messageId: z.string(), field: z.literal('body'), body: z.string() }),
        ),
      },
    },
  })
}
