import type { FastifyRequest } from 'fastify'
import type { z } from 'zod'
import { cursorPaginationQuery } from '@axon/contracts'
import type { PaginationParams } from '../../lib/pagination.js'

/**
 * Zod parses at the boundary; Fastify's AJV does not see these schemas.
 *
 * Two schema systems would mean two sources of truth, and `@axon/contracts` is
 * already the one that generates the OpenAPI document — so validation, the
 * spec, and the SDK stay derived from a single object. A `ZodError` thrown here
 * is converted to RFC 9457 by the error handler.
 */
export function parseBody<S extends z.ZodTypeAny>(schema: S, request: FastifyRequest): z.infer<S> {
  return schema.parse(request.body)
}

export function parseQuery<S extends z.ZodTypeAny>(schema: S, request: FastifyRequest): z.infer<S> {
  return schema.parse(request.query)
}

export function parseParams<S extends z.ZodTypeAny>(
  schema: S,
  request: FastifyRequest,
): z.infer<S> {
  return schema.parse(request.params)
}

export function pagination(request: FastifyRequest): PaginationParams {
  const parsed = cursorPaginationQuery.parse(request.query)
  return { limit: parsed.limit, ...(parsed.cursor ? { cursor: parsed.cursor } : {}) }
}
