/**
 * Prometheus scrape endpoint.
 *
 * Not exposed publicly in production — it is bound to the internal listener by
 * the deployment, and network policy is the control. Serving it here keeps a
 * second HTTP server out of the process.
 */
import type { FastifyPluginAsync } from 'fastify'
import { metricsText, registry } from '@axon/telemetry'

export const metricsRoutes: FastifyPluginAsync = async (app) => {
  app.get('/metrics', async (_request, reply) => {
    reply.type(registry.contentType)
    return metricsText()
  })
}
