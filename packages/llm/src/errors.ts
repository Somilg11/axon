/**
 * Classifies provider failures into: retry here, fail over, or give up.
 *
 * Getting this wrong is expensive in both directions — retrying a 400 burns
 * latency for a call that can never succeed; failing over on a schema-parse
 * error hides a prompt bug behind a second provider's bill.
 */
import { AppError, DependencyError, DependencyTimeoutError, ErrorCode } from '@axon/core'
import type { ProviderName } from './types.js'
import type { LlmCallMetadata } from './types.js'

export type LlmFailureKind =
  | 'rate_limit'
  | 'server_error'
  | 'timeout'
  | 'auth'
  | 'bad_request'
  | 'content_filter'
  | 'schema_parse'
  | 'unknown'

/** Failover is for the provider being unavailable, not for us asking wrongly. */
const FAILOVER_KINDS: ReadonlySet<LlmFailureKind> = new Set([
  'rate_limit',
  'server_error',
  'timeout',
  'auth', // a revoked key on one provider must not take the step down
])

export class LlmError extends AppError {
  readonly provider: ProviderName
  readonly model: string
  readonly kind: LlmFailureKind
  readonly metadata?: LlmCallMetadata

  constructor(args: {
    provider: ProviderName
    model: string
    kind: LlmFailureKind
    message: string
    cause?: unknown
    metadata?: LlmCallMetadata
  }) {
    super({
      code: args.kind === 'timeout' ? ErrorCode.DEPENDENCY_TIMEOUT : ErrorCode.DEPENDENCY_FAILED,
      status: args.kind === 'bad_request' || args.kind === 'schema_parse' ? 502 : 503,
      message: `${args.provider}/${args.model}: ${args.message}`,
      context: { provider: args.provider, model: args.model, kind: args.kind },
      cause: args.cause,
      retryable: FAILOVER_KINDS.has(args.kind),
    })
    this.provider = args.provider
    this.model = args.model
    this.kind = args.kind
    this.metadata = args.metadata
  }

  get shouldFailover(): boolean {
    return FAILOVER_KINDS.has(this.kind)
  }
}

export function classifyProviderError(error: unknown): LlmFailureKind {
  if (error instanceof DependencyTimeoutError) return 'timeout'
  if (error instanceof DependencyError) return 'server_error'

  const candidate = error as {
    name?: string
    message?: string
    statusCode?: number
    status?: number
  }
  const status = candidate?.statusCode ?? candidate?.status
  const message = (candidate?.message ?? '').toLowerCase()
  const name = candidate?.name ?? ''

  if (name === 'AbortError' || message.includes('timeout') || message.includes('timed out')) {
    return 'timeout'
  }
  if (name === 'AI_NoObjectGeneratedError' || name === 'AI_TypeValidationError')
    return 'schema_parse'
  if (message.includes('content filter') || message.includes('safety')) return 'content_filter'

  if (status === 429 || message.includes('rate limit') || message.includes('overloaded')) {
    return 'rate_limit'
  }
  if (status === 401 || status === 403) return 'auth'
  if (typeof status === 'number' && status >= 500) return 'server_error'
  if (typeof status === 'number' && status >= 400) return 'bad_request'
  return 'unknown'
}
