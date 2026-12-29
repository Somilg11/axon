/**
 * OpenTelemetry bootstrap — ONE TRACE PER RUN (docs/axon.md §20).
 *
 * A run's trace spans ingestion → orchestrator → each agent step → each LLM
 * call → each MCP tool → the enterprise API. That is what turns "why did this
 * run cost ₹40 and take 4 minutes" into a 30-second answer instead of an
 * afternoon.
 *
 * Must be imported BEFORE any instrumented library (pg, http, redis), so apps
 * call `startTracing()` from a dedicated pre-import module.
 */
import { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node'
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http'
import { resourceFromAttributes } from '@opentelemetry/resources'
import { NodeSDK } from '@opentelemetry/sdk-node'
import { ATTR_SERVICE_NAME, ATTR_SERVICE_VERSION } from '@opentelemetry/semantic-conventions'
import { SpanStatusCode, trace, type Span } from '@opentelemetry/api'
import { toAppError } from '@axon/core'

export interface TracingOptions {
  serviceName: string
  serviceVersion?: string
  endpoint?: string
  enabled?: boolean
}

let sdk: NodeSDK | undefined

export function startTracing(options: TracingOptions): void {
  if (!options.enabled || sdk) return

  sdk = new NodeSDK({
    resource: resourceFromAttributes({
      [ATTR_SERVICE_NAME]: options.serviceName,
      [ATTR_SERVICE_VERSION]: options.serviceVersion ?? '0.0.0',
      'deployment.environment': process.env.NODE_ENV ?? 'development',
    }),
    traceExporter: new OTLPTraceExporter({
      url: `${options.endpoint ?? 'http://localhost:4318'}/v1/traces`,
    }),
    instrumentations: [
      getNodeAutoInstrumentations({
        // Noise with no diagnostic value; every file read is not a span.
        '@opentelemetry/instrumentation-fs': { enabled: false },
      }),
    ],
  })

  sdk.start()
}

export async function stopTracing(): Promise<void> {
  await sdk?.shutdown()
  sdk = undefined
}

/** Span attribute names. Constants, so a typo cannot silently orphan a query. */
export const SpanAttr = {
  orgId: 'axon.org_id',
  workspaceId: 'axon.workspace_id',
  runId: 'axon.run_id',
  stepId: 'axon.step_id',
  category: 'axon.category',
  agent: 'axon.agent',
  provider: 'axon.provider',
  model: 'axon.model',
  promptVersion: 'axon.prompt_version',
  tool: 'axon.tool',
  policyDecision: 'axon.policy_decision',
  confidence: 'axon.confidence',
  tokensIn: 'axon.tokens_in',
  tokensOut: 'axon.tokens_out',
  costCredits: 'axon.cost_credits',
} as const

export const tracer = trace.getTracer('axon')

/**
 * Wraps `fn` in a span, recording exceptions with their AppError code so a
 * trace search can filter on failure class, not on stack-trace text.
 */
export async function withSpan<T>(
  name: string,
  attributes: Record<string, string | number | boolean | undefined>,
  fn: (span: Span) => Promise<T>,
): Promise<T> {
  return tracer.startActiveSpan(name, async (span) => {
    for (const [key, value] of Object.entries(attributes)) {
      if (value !== undefined) span.setAttribute(key, value)
    }
    try {
      const result = await fn(span)
      span.setStatus({ code: SpanStatusCode.OK })
      return result
    } catch (error) {
      const appError = toAppError(error)
      span.recordException(appError)
      span.setAttribute('axon.error_code', appError.code)
      span.setStatus({ code: SpanStatusCode.ERROR, message: appError.message })
      throw error
    } finally {
      span.end()
    }
  })
}
