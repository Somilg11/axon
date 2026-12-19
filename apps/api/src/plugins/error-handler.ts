/**
 * The API's error boundary. Nothing throws past this.
 *
 * Guarantees:
 *   * Every error leaves as RFC 9457 problem+json with a stable `code` (§21).
 *   * 5xx bodies never echo the internal message — the requestId is the bridge
 *     between what the customer sees and what the log holds.
 *   * Zod failures become structured field errors, not a wall of prose.
 *   * 5xx logs at error, 4xx at warn: a client sending bad input is not an
 *     incident, and treating it as one trains everyone to ignore the alert.
 */
import type { FastifyPluginAsync } from 'fastify'
import fp from 'fastify-plugin'
import { ZodError } from 'zod'
import {
  AppError,
  ErrorCode,
  NotFoundError,
  RateLimitedError,
  ValidationError,
  toAppError,
} from '@axon/core'

function normalize(error: unknown): AppError {
  if (error instanceof ZodError) {
    return new ValidationError('Request validation failed.', error.flatten())
  }

  const fastifyError = error as { statusCode?: number; code?: string; message?: string }

  if (fastifyError?.code === 'FST_ERR_VALIDATION') {
    return new ValidationError(fastifyError.message ?? 'Request validation failed.')
  }
  if (fastifyError?.statusCode === 404) {
    return new NotFoundError('Route')
  }
  if (fastifyError?.statusCode === 429) {
    return new RateLimitedError(60, 'api')
  }
  if (fastifyError?.statusCode === 413) {
    return new AppError({
      code: ErrorCode.PAYLOAD_TOO_LARGE,
      status: 413,
      message: 'Request payload is too large.',
      retryable: false,
    })
  }

  return toAppError(error)
}

const errorHandlerPlugin: FastifyPluginAsync = async (app) => {
  app.setErrorHandler((error, request, reply) => {
    const appError = normalize(error)
    const problem = appError.toProblem(request.requestId)

    const logPayload = {
      err: appError,
      method: request.method,
      url: request.url,
      statusCode: appError.status,
    }
    if (appError.status >= 500) request.log.error(logPayload, 'Request failed')
    else request.log.warn(logPayload, 'Request rejected')

    void reply.status(appError.status).type('application/problem+json').send(problem)
  })

  app.setNotFoundHandler((request, reply) => {
    const problem = new NotFoundError('Route').toProblem(request.requestId)
    void reply.status(404).type('application/problem+json').send(problem)
  })
}

export default fp(errorHandlerPlugin, { name: 'error-handler' })
