/**
 * Prometheus scrape endpoint.
 *
 * Serving it here keeps a second HTTP server out of the process. Network policy
 * is the first control, but a proxy misconfiguration should not publish traffic
 * and tenant-volume data, so production also requires METRICS_TOKEN.
 */
import { createHash, timingSafeEqual } from 'node:crypto'
import type { FastifyPluginAsync } from 'fastify'
import { NotFoundError } from '@axon/core'
import { metricsText, registry } from '@axon/telemetry'

const hash = (value: string) => createHash('sha256').update(value).digest()

export const metricsRoutes: FastifyPluginAsync = async (app) => {
  app.get('/metrics', async (request, reply) => {
    const { METRICS_TOKEN: token, NODE_ENV } = app.axon.env
    const allowed = token
      ? timingSafeEqual(hash(request.headers.authorization ?? ''), hash(`Bearer ${token}`))
      : NODE_ENV !== 'production'
    // 404, not 401: do not advertise the endpoint to a scanner.
    if (!allowed) throw new NotFoundError('Route')
    reply.type(registry.contentType)
    return metricsText()
  })
}
