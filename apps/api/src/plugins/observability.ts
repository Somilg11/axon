/**
 * Per-request logging and RED metrics.
 *
 * The route TEMPLATE is the metric label, never the raw URL — labelling by
 * `/v1/orders/ord_01J…` gives Prometheus one time series per order and takes
 * the instance down.
 */
import type { FastifyPluginAsync } from 'fastify'
import fp from 'fastify-plugin'
import { httpRequestDuration } from '@axon/telemetry'

const observabilityPlugin: FastifyPluginAsync = async (app) => {
  app.addHook('onResponse', (request, reply, done) => {
    const route = request.routeOptions?.url ?? 'unmatched'
    httpRequestDuration.observe(
      { method: request.method, route, status: String(reply.statusCode) },
      reply.elapsedTime / 1000,
    )
    // Health probes fire every few seconds; logging them buries real traffic.
    if (!route.startsWith('/health')) {
      request.log.info(
        {
          method: request.method,
          route,
          status: reply.statusCode,
          durationMs: Math.round(reply.elapsedTime),
        },
        'request completed',
      )
    }
    done()
  })
}

export default fp(observabilityPlugin, { name: 'observability' })
