import { botRoutes } from './bots.js'
import type { FastifyPluginAsync } from 'fastify'
import { authRoutes } from './auth.js'
import { conversationRoutes } from './conversations.js'
import { customerRoutes } from './customers.js'
import { orderRoutes } from './orders.js'
import { paymentRoutes } from './payments.js'
import { refundRoutes } from './refunds.js'
import { runRoutes } from './runs.js'
import { knowledgeRoutes } from './knowledge.js'

/**
 * The public v1 surface.
 *
 * The tenant portal is a client of exactly these routes, not of a private API
 * (§21) — the best forcing function for API quality there is, and the reason
 * the response shapes carry aggregates rather than leaving the UI to correlate.
 */
export const v1Routes: FastifyPluginAsync = async (app) => {
  await app.register(authRoutes)
  await app.register(botRoutes)
  await app.register(customerRoutes)
  await app.register(orderRoutes)
  await app.register(paymentRoutes)
  await app.register(refundRoutes)
  await app.register(conversationRoutes)
  await app.register(runRoutes)
  await app.register(knowledgeRoutes)
}
