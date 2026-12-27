/**
 * Structured JSON logging with redaction at the emitter (docs/axon.md §13.2).
 *
 * Three deliberate choices:
 *  1. `redact()` runs on the merge object BEFORE pino serializes it. Scrubbing
 *     downstream is a race you eventually lose.
 *  2. Ambient context (request/run/org ids) is mixed into every line, so a log
 *     search on a run id returns the whole story without manual threading.
 *  3. Errors serialize as an AppError-shaped object (code, status, context) —
 *     a stack trace alone is not enough to triage an agent failure.
 */
import { createRequire } from 'node:module'
import { pino, type Logger as PinoLogger } from 'pino'
import { isAppError, redact, toAppError } from '@axon/core'
import { getContext } from './context.js'

export type Logger = PinoLogger

export interface LoggerOptions {
  serviceName: string
  level?: string
  pretty?: boolean
}

function serializeError(error: unknown) {
  const appError = toAppError(error)
  return {
    name: appError.name,
    code: appError.code,
    status: appError.status,
    message: appError.message,
    retryable: appError.retryable,
    context: redact(appError.context),
    stack: appError.stack,
    cause:
      appError.cause instanceof Error
        ? { name: appError.cause.name, message: appError.cause.message }
        : undefined,
    isAppError: isAppError(error),
  }
}

/**
 * Must run before `redact()`. Redaction copies an Error into a plain object with
 * no message or stack, so a pino serializer, which runs later, has nothing left
 * to report and every failure logs as "Unknown error thrown."
 */
function withSerializedErrors(object: Record<string, unknown>) {
  return Object.fromEntries(
    Object.entries(object).map(([key, value]) => [
      key,
      value instanceof Error ? serializeError(value) : value,
    ]),
  )
}

const require_ = createRequire(import.meta.url)

/**
 * Pretty printing is a development nicety and must never be a production
 * dependency: `pino-pretty` runs in a worker thread and costs real throughput.
 * If it is not installed, fall back to JSON silently rather than refusing to
 * boot — a logging preference is not a reason for a container to crash-loop.
 */
function prettyTransportAvailable(): boolean {
  try {
    require_.resolve('pino-pretty')
    return true
  } catch {
    return false
  }
}

export function createLogger(options: LoggerOptions): Logger {
  const pretty =
    (options.pretty ?? process.env.NODE_ENV === 'development') && prettyTransportAvailable()

  return pino({
    name: options.serviceName,
    level: options.level ?? process.env.LOG_LEVEL ?? 'info',
    base: { service: options.serviceName, pid: process.pid },
    timestamp: pino.stdTimeFunctions.isoTime,
    formatters: {
      level: (label) => ({ level: label }),
      // Ambient ids + redaction, applied to every single line.
      log: (object) => ({
        ...getContext(),
        ...(redact(withSerializedErrors(object)) as Record<string, unknown>),
      }),
    },
    // Already serialized above; pino's default would append the cause to the message again.
    serializers: { err: (error: unknown) => error },
    ...(pretty
      ? {
          transport: {
            target: 'pino-pretty',
            options: { colorize: true, translateTime: 'HH:MM:ss.l', ignore: 'pid,service' },
          },
        }
      : {}),
  })
}

/** Fallback logger for module scope before an app has built its own. */
export const rootLogger = createLogger({ serviceName: process.env.OTEL_SERVICE_NAME ?? 'axon' })
