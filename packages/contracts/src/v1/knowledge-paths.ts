import type { OpenAPIRegistry } from '@asteasolutions/zod-to-openapi'
import { z } from 'zod'
import { problemDetails } from '../common/primitives.js'
import {
  ingestDocument,
  transitionDocument,
  searchKnowledge,
  knowledgeDocument,
  knowledgeSearchResult,
} from './knowledge.js'

const json = (schema: z.ZodTypeAny) => ({ 'application/json': { schema } })
const errors = Object.fromEntries(
  [400, 401, 403, 404, 409, 429, 500, 503].map((code) => [
    code,
    {
      description: `Request failed (${code})`,
      content: { 'application/problem+json': { schema: problemDetails } },
    },
  ]),
)

/** The public API and preview use identical schemas and policy-date semantics. */
export function registerKnowledgePaths(registry: OpenAPIRegistry) {
  const security = [{ SessionBearer: [] }]
  const headers = z.object({ 'x-axon-workspace': z.string().min(1) })
  registry.registerPath({
    method: 'get',
    path: '/knowledge',
    tags: ['Knowledge'],
    security,
    summary: 'List the most recent 100 knowledge source versions in a workspace',
    request: { headers },
    responses: {
      ...errors,
      200: {
        description: 'Knowledge documents',
        content: json(z.object({ data: z.array(knowledgeDocument) })),
      },
    },
  })
  registry.registerPath({
    method: 'post',
    path: '/knowledge',
    tags: ['Knowledge'],
    security,
    summary: 'Index an immutable Markdown draft for review',
    description:
      'Requires knowledge:write and Idempotency-Key. Models run locally. Explicit axon-constraints JSON is extracted once, not inferred from prose. Use a new sourceRef for each version. Drafts are excluded from retrieval until explicitly published.',
    request: {
      headers: headers.extend({ 'idempotency-key': z.string().min(1) }),
      body: { content: json(ingestDocument) },
    },
    responses: { ...errors, 201: { description: 'Indexed', content: json(knowledgeDocument) } },
  })
  registry.registerPath({
    method: 'post',
    path: '/knowledge/{id}/transitions',
    tags: ['Knowledge'],
    security,
    summary: 'Publish a reviewed draft or archive a source version',
    description:
      'Requires knowledge:write and Idempotency-Key. Publication rejects overlapping conflicting constraints. supersedesId atomically closes a matching predecessor at the new start date; historical retrieval remains available.',
    request: {
      params: z.object({ id: z.string().min(1) }),
      headers: headers.extend({ 'idempotency-key': z.string().min(1) }),
      body: { content: json(transitionDocument) },
    },
    responses: {
      ...errors,
      200: { description: 'Transitioned', content: json(knowledgeDocument) },
    },
  })
  registry.registerPath({
    method: 'get',
    path: '/knowledge/{id}',
    tags: ['Knowledge'],
    security,
    summary: 'Review a source version and its extracted constraints',
    request: { headers, params: z.object({ id: z.string().min(1) }) },
    responses: {
      ...errors,
      200: {
        description: 'Source for review',
        content: json(knowledgeDocument.extend({ content: z.string() })),
      },
    },
  })
  registry.registerPath({
    method: 'post',
    path: '/knowledge/search',
    tags: ['Knowledge'],
    security,
    summary: 'Hybrid retrieval preview for the policy in force at asOf',
    description:
      'Workspace-local vector and full-text ranks are fused and cross-encoder reranked. Validity is [effectiveFrom, effectiveTo). grounded describes retrieved evidence, not validation of a generated answer. Insufficient relevance returns no hits.',
    request: { headers, body: { content: json(searchKnowledge) } },
    responses: {
      ...errors,
      200: { description: 'Retrieved evidence', content: json(knowledgeSearchResult) },
    },
  })
}
