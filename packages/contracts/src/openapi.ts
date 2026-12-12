/**
 * OpenAPI is GENERATED from the Zod schemas, never hand-written.
 *
 * The tenant portal is a client of the public API (docs/axon.md §21), so the
 * spec and the SDK must be derived from the same objects the server validates
 * with. CI fails on drift — a spec that disagrees with the runtime is worse
 * than no spec at all.
 */
import {
  OpenAPIRegistry,
  OpenApiGeneratorV31,
  extendZodWithOpenApi,
} from '@asteasolutions/zod-to-openapi'
import type { OpenAPIObject } from 'openapi3-ts/oas31'
import { z } from 'zod'
import { healthResponse } from './common/health.js'
import { problemDetails } from './common/primitives.js'
import { registerV1Paths } from './v1/openapi-paths.js'
import { registerRunPaths } from './v1/run-paths.js'
import { registerKnowledgePaths } from './v1/knowledge-paths.js'

extendZodWithOpenApi(z)

export const registry = new OpenAPIRegistry()

registry.register('ProblemDetails', problemDetails)
registry.register('HealthResponse', healthResponse)

registry.registerPath({
  method: 'get',
  path: '/health/live',
  summary: 'Liveness probe',
  description: 'Process is running. Failure means restart me.',
  tags: ['System'],
  responses: {
    200: { description: 'Alive', content: { 'application/json': { schema: healthResponse } } },
  },
})

registry.registerPath({
  method: 'get',
  path: '/health/ready',
  summary: 'Readiness probe',
  description:
    'Process can serve traffic (dependencies reachable). Failure removes the instance from the load balancer without restarting it.',
  tags: ['System'],
  responses: {
    200: { description: 'Ready', content: { 'application/json': { schema: healthResponse } } },
    503: {
      description: 'Not ready',
      content: { 'application/problem+json': { schema: problemDetails } },
    },
  },
})

registerV1Paths(registry)
registerRunPaths(registry)
registerKnowledgePaths(registry)

export function buildOpenApiDocument(): OpenAPIObject {
  const generator = new OpenApiGeneratorV31(registry.definitions)
  return generator.generateDocument({
    openapi: '3.1.0',
    info: {
      title: 'AXON API',
      version: '1.0.0',
      description:
        'Autonomous Experience & Resolution Network. Errors are RFC 9457 problem+json; switch on `code`, not on HTTP status.',
    },
    servers: [{ url: '/v1' }],
    tags: [
      { name: 'System', description: 'Health and diagnostics' },
      { name: 'Conversations', description: 'Tickets and messages' },
      { name: 'Customers', description: 'Customer records' },
      { name: 'Orders', description: 'Orders and their lifecycle' },
      { name: 'Payments', description: 'Payments, ledger, and webhook recovery' },
      { name: 'Refunds', description: 'Refund eligibility and issuance' },
    ],
  })
}
