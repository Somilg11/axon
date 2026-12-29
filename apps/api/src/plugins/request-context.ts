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
/** Inbound ids reach logs and audit rows, so an arbitrary caller string is not accepted. */
const VALID_ID = /^[A-Za-z0-9._:-]{1,128}$/

const requestContextPlugin: FastifyPluginAsync = async (app) => {
  app.addHook('onRequest', (request, reply, done) => {
    const inbound = request.headers[HEADER]
    const requestId =
      typeof inbound === 'string' && VALID_ID.test(inbound) ? inbound : newRequestId()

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
