/**
 * Assigns a request id and opens the ambient context for the whole request.
 *
 * The id is taken from an inbound `x-request-id` when present — so a trace
 * survives across service hops and appears in the tenant's Developer Hub log
 * (§9.12) — and echoed on the response so a customer can quote it in a ticket.
 */
import type { FastifyPluginAsync } from 'fastify'
import fp from 'fastify-plugin'
import { newRequestId } from '@axon/core'
import { runWithContext } from '@axon/telemetry'

const HEADER = 'x-request-id'

const requestContextPlugin: FastifyPluginAsync = async (app) => {
  app.addHook('onRequest', (request, reply, done) => {
    const inbound = request.headers[HEADER]
    const requestId = (Array.isArray(inbound) ? inbound[0] : inbound) || newRequestId()

    request.requestId = requestId
    reply.header(HEADER, requestId)

    // Everything downstream — handlers, Prisma, the LLM client — runs inside
    // this store, so no function has to thread the id through its signature.
    runWithContext({ requestId }, done)
  })
}

declare module 'fastify' {
  interface FastifyRequest {
    requestId: string
  }
}

export default fp(requestContextPlugin, { name: 'request-context' })
