import type { FastifyInstance, FastifyReply, FastifyRequest, RouteHandlerMethod } from 'fastify'
import { withTenant } from '@axon/db'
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

/**
 * Runs a handler inside a transaction pinned to the caller's organization.
 *
 * Row-level security is keyed on a session variable, and a session variable
 * only means anything on one connection — so the unit of work has to be a
 * transaction. Wrapping at the handler is explicit and visible in every route
 * file; a Fastify hook cannot do it, because hooks run before and after a
 * handler rather than around it.
 *
 * Inside, services read the tenant-bound client automatically through the
 * service context, so no service has to know this happened.
 */
export function scoped(handler: RouteHandlerMethod): RouteHandlerMethod {
  const scopedHandler: RouteHandlerMethod = function (
    this: FastifyInstance,
    request: FastifyRequest,
    reply: FastifyReply,
  ) {
    return withTenant(request.server.axon.prisma, request.tenant, () =>
      Promise.resolve(handler.call(this, request, reply)),
    )
  }
  return scopedHandler
}
