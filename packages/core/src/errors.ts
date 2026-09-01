/**
 * Error taxonomy for AXON.
 *
 * Two rules hold everywhere:
 *  1. Errors crossing a process boundary serialize to RFC 9457 problem+json
 *     with a STABLE `type` URI and a STABLE machine `code` (docs/axon.md §21).
 *     Clients switch on `code`; humans read `detail`.
 *  2. An error either carries the context needed to debug it or it is a bug.
 *     `context` is structured, never interpolated into the message.
 */

export const ERROR_TYPE_BASE = 'https://errors.axon.dev'

/** Stable machine codes. Append-only — never renumber, never reuse. */
export const ErrorCode = {
  // 4xx — caller's fault
  VALIDATION_FAILED: 'validation_failed',
  UNAUTHENTICATED: 'unauthenticated',
  FORBIDDEN: 'forbidden',
  NOT_FOUND: 'not_found',
  CONFLICT: 'conflict',
  PRECONDITION_FAILED: 'precondition_failed',
  RATE_LIMITED: 'rate_limited',
  IDEMPOTENCY_KEY_REUSED: 'idempotency_key_reused',
  PAYLOAD_TOO_LARGE: 'payload_too_large',

  // 4xx — domain invariants (docs/axon.md §7 policy engine)
  INVARIANT_VIOLATION: 'invariant_violation',
  POLICY_BLOCKED: 'policy_blocked',
  APPROVAL_REQUIRED: 'approval_required',
  BUDGET_EXCEEDED: 'budget_exceeded',
  DEADLINE_EXCEEDED: 'deadline_exceeded',

  // 5xx — our fault
  INTERNAL: 'internal_error',
  NOT_IMPLEMENTED: 'not_implemented',
  DEPENDENCY_FAILED: 'dependency_failed',
  DEPENDENCY_TIMEOUT: 'dependency_timeout',
  CIRCUIT_OPEN: 'circuit_open',
  CONFIGURATION_ERROR: 'configuration_error',
} as const

export type ErrorCodeValue = (typeof ErrorCode)[keyof typeof ErrorCode]

export interface ProblemDetails {
  type: string
  title: string
  status: number
  code: ErrorCodeValue
  detail: string
  requestId?: string
  errors?: unknown
  [key: string]: unknown
}

export interface AppErrorOptions {
  code: ErrorCodeValue
  status: number
  message: string
  /** Structured debug context. Redacted before it reaches logs or a client. */
  context?: Record<string, unknown>
  /** Extra members exposed on the problem+json body. Must be safe to publish. */
  publicContext?: Record<string, unknown>
  cause?: unknown
  /** Whether a caller may safely retry the identical request. */
  retryable?: boolean
}

/** Base class. Never thrown directly — subclasses carry the intent. */
export class AppError extends Error {
  readonly code: ErrorCodeValue
  readonly status: number
  readonly context: Record<string, unknown>
  readonly publicContext: Record<string, unknown>
  readonly retryable: boolean
  readonly isAppError = true as const

  constructor(options: AppErrorOptions) {
    super(options.message, options.cause !== undefined ? { cause: options.cause } : undefined)
    this.name = new.target.name
    this.code = options.code
    this.status = options.status
    this.context = options.context ?? {}
    this.publicContext = options.publicContext ?? {}
    this.retryable = options.retryable ?? options.status >= 500
    Error.captureStackTrace?.(this, new.target)
  }

  /** 5xx bodies never leak `detail` — the message may contain internals. */
  toProblem(requestId?: string): ProblemDetails {
    const isServer = this.status >= 500
    return {
      type: `${ERROR_TYPE_BASE}/${this.code}`,
      title: humanTitle(this.code),
      status: this.status,
      code: this.code,
      detail: isServer ? 'An internal error occurred.' : this.message,
      ...(requestId ? { requestId } : {}),
      ...this.publicContext,
    }
  }
}

export class ValidationError extends AppError {
  constructor(message: string, issues?: unknown, context?: Record<string, unknown>) {
    super({
      code: ErrorCode.VALIDATION_FAILED,
      status: 400,
      message,
      context: context ?? {},
      publicContext: issues !== undefined ? { errors: issues } : {},
      retryable: false,
    })
  }
}

export class UnauthenticatedError extends AppError {
  constructor(message = 'Authentication required.', context?: Record<string, unknown>) {
    super({ code: ErrorCode.UNAUTHENTICATED, status: 401, message, context, retryable: false })
  }
}

/**
 * Deny-by-default authorization failure (docs/axon.md §8.4).
 * Every construction of this is logged — denials are how you find bugs AND attacks.
 */
export class ForbiddenError extends AppError {
  constructor(message = 'Not permitted.', context?: Record<string, unknown>) {
    super({ code: ErrorCode.FORBIDDEN, status: 403, message, context, retryable: false })
  }
}

export class NotFoundError extends AppError {
  constructor(resource: string, id?: string) {
    super({
      code: ErrorCode.NOT_FOUND,
      status: 404,
      message: `${resource} not found.`,
      context: { resource, id },
      retryable: false,
    })
  }
}

export class ConflictError extends AppError {
  constructor(message: string, context?: Record<string, unknown>) {
    super({ code: ErrorCode.CONFLICT, status: 409, message, context, retryable: false })
  }
}

/**
 * A domain rule said no. Distinct from ValidationError: the input was
 * well-formed, the world just does not permit it (illegal order transition,
 * refund outside its window). Carries a stable `rule` id so the UI, the eval
 * suite, and the policy engine can all reason about it.
 */
export class InvariantViolationError extends AppError {
  readonly rule: string
  constructor(rule: string, message: string, context?: Record<string, unknown>) {
    super({
      code: ErrorCode.INVARIANT_VIOLATION,
      status: 422,
      message,
      context: { rule, ...context },
      publicContext: { rule },
      retryable: false,
    })
    this.rule = rule
  }
}

export class RateLimitedError extends AppError {
  constructor(retryAfterSeconds: number, scope: string) {
    super({
      code: ErrorCode.RATE_LIMITED,
      status: 429,
      message: `Rate limit exceeded for ${scope}.`,
      context: { scope },
      publicContext: { retryAfter: retryAfterSeconds, scope },
      retryable: true,
    })
  }
}

export class DependencyError extends AppError {
  constructor(dependency: string, message: string, cause?: unknown, retryable = true) {
    super({
      code: ErrorCode.DEPENDENCY_FAILED,
      status: 502,
      message: `${dependency}: ${message}`,
      context: { dependency },
      cause,
      retryable,
    })
  }
}

export class DependencyTimeoutError extends AppError {
  constructor(dependency: string, timeoutMs: number, cause?: unknown) {
    super({
      code: ErrorCode.DEPENDENCY_TIMEOUT,
      status: 504,
      message: `${dependency} timed out after ${timeoutMs}ms.`,
      context: { dependency, timeoutMs },
      cause,
      retryable: true,
    })
  }
}

export class CircuitOpenError extends AppError {
  constructor(dependency: string, reopensAt: number) {
    super({
      code: ErrorCode.CIRCUIT_OPEN,
      status: 503,
      message: `Circuit open for ${dependency}.`,
      context: { dependency, reopensAt },
      retryable: true,
    })
  }
}

export class ConfigurationError extends AppError {
  constructor(message: string, context?: Record<string, unknown>) {
    super({
      code: ErrorCode.CONFIGURATION_ERROR,
      status: 500,
      message,
      context,
      retryable: false,
    })
  }
}

export class InternalError extends AppError {
  constructor(message: string, cause?: unknown, context?: Record<string, unknown>) {
    super({ code: ErrorCode.INTERNAL, status: 500, message, cause, context })
  }
}

export function isAppError(error: unknown): error is AppError {
  return (
    error instanceof AppError ||
    (typeof error === 'object' && error !== null && 'isAppError' in error)
  )
}

/**
 * Last line of defence: anything thrown anywhere becomes an AppError.
 * Never lets a raw Error reach a transport layer.
 */
export function toAppError(error: unknown): AppError {
  if (isAppError(error)) return error as AppError
  if (error instanceof Error) return new InternalError(error.message, error)
  return new InternalError('Unknown error thrown.', error, { thrown: typeof error })
}

function humanTitle(code: ErrorCodeValue): string {
  return code
    .split('_')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ')
}
