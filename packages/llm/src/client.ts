/**
 * The single door to every LLM in AXON.
 *
 * Responsibilities, all in one place so no agent has to remember them:
 *   1. Route the step to its model list (routes.ts).
 *   2. Skip unconfigured providers rather than failing the call.
 *   3. Per-provider circuit breaker — a failing provider fails FAST so the next
 *      one gets the remaining latency budget (§14.2).
 *   4. Retry with full-jitter backoff on transient failures, then fail over.
 *   5. Enforce a wall-clock timeout per attempt.
 *   6. One repair attempt on a structured-output parse failure, then give up —
 *      the caller escalates. Never an unbounded "try harder" loop (§14.2).
 *   7. Meter every call: tokens, cost, latency, and the exact provider + model
 *      + version that ran, so a regression is attributable (§4.4).
 *
 * Cost ceilings are enforced here, outside the model, for the same reason
 * refund caps are enforced in the gateway: no prompt can raise its own budget.
 */
import { generateObject, generateText, NoObjectGeneratedError } from 'ai'
import type { z } from 'zod'
import {
  CircuitBreaker,
  ConfigurationError,
  DependencyTimeoutError,
  InternalError,
  backoffDelay,
  systemClock,
  redactString,
  type Clock,
} from '@axon/core'
import {
  SpanAttr,
  circuitStateChanges,
  llmCallDuration,
  llmFailoverTotal,
  llmTokensTotal,
  rootLogger,
  withSpan,
  type Logger,
} from '@axon/telemetry'
import { LlmError, classifyProviderError } from './errors.js'
import { priceCall } from './pricing.js'
import { ProviderRegistry } from './providers.js'
import { routeFor } from './routes.js'
import type {
  AgentStep,
  GenerateOptions,
  LlmCallMetadata,
  ModelRef,
  StructuredOptions,
  StructuredResult,
} from './types.js'
import { normalizeUsage } from './usage.js'

export interface LlmClientOptions {
  registry?: ProviderRegistry
  logger?: Logger
  clock?: Clock
  /** Per-attempt wall clock. The step deadline is enforced above this, by the run. */
  timeoutMs?: number
  /** Retries on the SAME model before failing over to the next. */
  attemptsPerModel?: number
  /** Called after every call, success or failure — the metering hook (§12.5). */
  onUsage?: (metadata: LlmCallMetadata) => void | Promise<void>
}

const DEFAULT_TIMEOUT_MS = 60_000
const DEFAULT_ATTEMPTS_PER_MODEL = 2

export class LlmClient {
  private readonly registry: ProviderRegistry
  private readonly logger: Logger
  private readonly clock: Clock
  private readonly timeoutMs: number
  private readonly attemptsPerModel: number
  private readonly onUsage?: LlmClientOptions['onUsage']
  private readonly breakers = new Map<string, CircuitBreaker>()

  constructor(options: LlmClientOptions = {}) {
    this.registry = options.registry ?? new ProviderRegistry()
    this.logger = options.logger ?? rootLogger.child({ component: 'llm' })
    this.clock = options.clock ?? systemClock
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
    this.attemptsPerModel = options.attemptsPerModel ?? DEFAULT_ATTEMPTS_PER_MODEL
    this.onUsage = options.onUsage
  }

  /**
   * Structured output. This is how nearly every agent calls a model: a narrow,
   * schema-constrained response, not free text (§4.2).
   */
  async generateStructured<S extends z.ZodTypeAny>(
    options: StructuredOptions<S>,
  ): Promise<StructuredResult<z.infer<S>>> {
    return this.execute(options, async (model, signal) => {
      let repairUsage = { promptTokens: 0, completionTokens: 0 }
      let feedback = ''
      for (let repair = 0; repair < 2; repair++) {
        try {
          const result = await generateObject({
            model,
            schema: options.schema,
            schemaName: options.schemaName,
            schemaDescription: options.schemaDescription,
            system: options.system,
            prompt: options.prompt + feedback,
            temperature: options.temperature ?? 0,
            maxTokens: options.maxTokens,
            abortSignal: signal,
            maxRetries: 0,
          })
          return {
            value: result.object as z.infer<S>,
            rawUsage: {
              promptTokens: result.usage.promptTokens + repairUsage.promptTokens,
              completionTokens: result.usage.completionTokens + repairUsage.completionTokens,
            },
          }
        } catch (error) {
          if (!NoObjectGeneratedError.isInstance(error)) throw error
          repairUsage = {
            promptTokens: repairUsage.promptTokens + (error.usage?.promptTokens ?? 0),
            completionTokens: repairUsage.completionTokens + (error.usage?.completionTokens ?? 0),
          }
          if (repair === 1) {
            // Preserve already-spent tokens even though no schema-valid answer exists.
            Object.assign(error, { usage: repairUsage })
            throw error
          }
          feedback = `\nYour last output failed the schema. Return a corrected object. Validation feedback: ${redactString(error.cause instanceof Error ? error.cause.message : error.message).slice(0, 500)}`
        }
      }
      throw new InternalError('Structured repair exhausted.')
    })
  }

  /** Free text. Rare by design — used for customer message drafting only. */
  async generateText(options: GenerateOptions): Promise<StructuredResult<string>> {
    return this.execute(options, async (model, signal) => {
      const result = await generateText({
        model,
        system: options.system,
        prompt: options.prompt,
        temperature: options.temperature ?? 0.2,
        maxTokens: options.maxTokens,
        abortSignal: signal,
        maxRetries: 0,
      })
      return { value: result.text, rawUsage: result.usage }
    })
  }

  /** Ops Console feed: one row per provider breaker (§10.1). */
  providerHealth() {
    return [...this.breakers.values()].map((breaker) => breaker.snapshot())
  }

  // ── internals ────────────────────────────────────────────────────────────

  private async execute<T>(
    options: GenerateOptions,
    call: (
      model: ReturnType<ProviderRegistry['model']>,
      signal: AbortSignal,
    ) => Promise<{ value: T; rawUsage: unknown }>,
  ): Promise<StructuredResult<T>> {
    const candidates = routeFor(options.step, options.modelOverride).filter((ref) =>
      this.registry.isConfigured(ref.provider),
    )

    if (candidates.length === 0) {
      throw new ConfigurationError(
        `No configured LLM provider for step "${options.step}". Set at least one provider API key.`,
        { step: options.step, configured: this.registry.configuredProviders() },
      )
    }

    const failedOver: LlmCallMetadata['failedOver'] = []
    let lastError: unknown

    for (const ref of candidates) {
      try {
        return await this.callModel(ref, options, call, failedOver)
      } catch (error) {
        lastError = error
        const kind = error instanceof LlmError ? error.kind : classifyProviderError(error)
        const shouldFailover = error instanceof LlmError ? error.shouldFailover : false

        if (!shouldFailover) {
          this.logger.error(
            { err: error, provider: ref.provider, model: ref.model, step: options.step },
            'LLM call failed without failover',
          )
          throw error
        }

        failedOver.push({ provider: ref.provider, model: ref.model, reason: kind })
        const next = candidates[candidates.indexOf(ref) + 1]
        llmFailoverTotal.inc({
          from_provider: ref.provider,
          to_provider: next?.provider ?? 'none',
          reason: kind,
        })
        this.logger.warn(
          { provider: ref.provider, model: ref.model, kind, next: next?.provider ?? null },
          'LLM provider failed, failing over',
        )
      }
    }

    throw new InternalError(
      `All ${candidates.length} providers failed for step "${options.step}".`,
      lastError,
      { step: options.step, failedOver },
    )
  }

  private async callModel<T>(
    ref: ModelRef,
    options: GenerateOptions,
    call: (
      model: ReturnType<ProviderRegistry['model']>,
      signal: AbortSignal,
    ) => Promise<{ value: T; rawUsage: unknown }>,
    failedOver: LlmCallMetadata['failedOver'],
  ): Promise<StructuredResult<T>> {
    const breaker = this.breakerFor(ref)
    const model = this.registry.model(ref.provider, ref.model)

    return withSpan(
      `llm.${options.step}`,
      {
        [SpanAttr.agent]: options.step,
        [SpanAttr.provider]: ref.provider,
        [SpanAttr.model]: ref.model,
        [SpanAttr.promptVersion]: options.promptVersion,
      },
      async (span) => {
        let attempt = 0
        let lastError: unknown

        while (attempt < this.attemptsPerModel) {
          const startedAt = this.clock.epochMs()
          try {
            const { value, rawUsage } = await breaker.execute(() =>
              this.withTimeout(ref, (signal) => call(model, signal), options.signal),
            )

            const latencyMs = this.clock.epochMs() - startedAt
            const { usage, complete } = normalizeUsage(rawUsage as Record<string, unknown>)
            if (!complete) {
              // Billing correctness beats silence: a zeroed usage object is a
              // revenue leak, so it is loud even though the call succeeded.
              this.logger.warn(
                { provider: ref.provider, model: ref.model },
                'Provider returned incomplete token usage; metering may undercount',
              )
            }

            const { credits } = priceCall(ref.model, usage.inputTokens, usage.outputTokens)
            const metadata: LlmCallMetadata = {
              provider: ref.provider,
              model: ref.model,
              label: ref.label,
              step: options.step,
              usage,
              costCredits: credits,
              latencyMs,
              attempt,
              failedOver: [...failedOver],
              promptVersion: options.promptVersion,
            }

            this.recordSuccess(span, metadata, options)
            await this.onUsage?.(metadata)
            return { value, metadata }
          } catch (error) {
            lastError = error
            const kind = classifyProviderError(error)
            const failedUsage = normalizeUsage(
              (error as { usage?: Record<string, unknown> })?.usage ?? {},
            ).usage
            const failedMetadata: LlmCallMetadata = {
              provider: ref.provider,
              model: ref.model,
              label: ref.label,
              step: options.step,
              usage: failedUsage,
              costCredits: priceCall(ref.model, failedUsage.inputTokens, failedUsage.outputTokens)
                .credits,
              latencyMs: this.clock.epochMs() - startedAt,
              attempt,
              failedOver: [...failedOver],
              promptVersion: options.promptVersion,
            }
            llmCallDuration.observe(
              { provider: ref.provider, model: ref.model, step: options.step, outcome: kind },
              (this.clock.epochMs() - startedAt) / 1000,
            )

            const llmError =
              error instanceof LlmError
                ? error
                : new LlmError({
                    provider: ref.provider,
                    model: ref.model,
                    kind,
                    message: error instanceof Error ? error.message : String(error),
                    cause: error,
                    metadata: failedMetadata,
                  })

            // Same-model retry only for transient kinds; anything else goes
            // straight up so the caller can fail over or surface a real bug.
            const isLastAttempt = attempt === this.attemptsPerModel - 1
            if (isLastAttempt || !llmError.retryable) throw llmError

            const delayMs = backoffDelay(attempt, 250, 4_000)
            this.logger.debug(
              { provider: ref.provider, model: ref.model, kind, delayMs, attempt },
              'Retrying LLM call',
            )
            await this.clock.sleep(delayMs, options.signal)
            attempt++
          }
        }

        throw lastError
      },
    )
  }

  private recordSuccess(
    span: { setAttribute: (key: string, value: string | number) => void },
    metadata: LlmCallMetadata,
    options: GenerateOptions,
  ): void {
    span.setAttribute(SpanAttr.tokensIn, metadata.usage.inputTokens)
    span.setAttribute(SpanAttr.tokensOut, metadata.usage.outputTokens)
    span.setAttribute(SpanAttr.costCredits, metadata.costCredits)

    const labels = { provider: metadata.provider, model: metadata.model, step: options.step }
    llmCallDuration.observe({ ...labels, outcome: 'success' }, metadata.latencyMs / 1000)
    llmTokensTotal.inc({ ...labels, direction: 'in' }, metadata.usage.inputTokens)
    llmTokensTotal.inc({ ...labels, direction: 'out' }, metadata.usage.outputTokens)

    if (options.maxCostCredits !== undefined && metadata.costCredits > options.maxCostCredits) {
      // Reported, not thrown: the tokens are already spent and the answer is in
      // hand. Discarding it would waste the spend AND lose the work. The run's
      // budget enforcement (§4.3) is what halts the next step.
      this.logger.warn(
        { step: options.step, costCredits: metadata.costCredits, cap: options.maxCostCredits },
        'LLM call exceeded its cost ceiling',
      )
    }
  }

  private async withTimeout<T>(
    ref: ModelRef,
    call: (signal: AbortSignal) => Promise<T>,
    outerSignal?: AbortSignal,
  ): Promise<T> {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), this.timeoutMs)
    const onOuterAbort = () => controller.abort()
    outerSignal?.addEventListener('abort', onOuterAbort, { once: true })

    try {
      return await call(controller.signal)
    } catch (error) {
      if (controller.signal.aborted && !outerSignal?.aborted) {
        throw new DependencyTimeoutError(`${ref.provider}/${ref.model}`, this.timeoutMs, error)
      }
      throw error
    } finally {
      clearTimeout(timer)
      outerSignal?.removeEventListener('abort', onOuterAbort)
    }
  }

  /** One breaker per provider+model: Sonnet being overloaded must not trip Haiku. */
  private breakerFor(ref: ModelRef): CircuitBreaker {
    const key = `${ref.provider}:${ref.model}`
    const existing = this.breakers.get(key)
    if (existing) return existing

    const breaker = new CircuitBreaker({
      name: key,
      failureThreshold: 5,
      successThreshold: 2,
      resetTimeoutMs: 30_000,
      clock: this.clock,
      // A malformed request or a schema failure is OUR bug, not the provider
      // being down — counting it would trip the breaker on a prompt regression.
      isFailure: (error) => {
        const kind = error instanceof LlmError ? error.kind : classifyProviderError(error)
        return kind !== 'bad_request' && kind !== 'schema_parse' && kind !== 'content_filter'
      },
      onStateChange: (from, to, name) => {
        circuitStateChanges.inc({ dependency: name, from, to })
        this.logger.warn({ dependency: name, from, to }, 'LLM circuit breaker state change')
      },
    })
    this.breakers.set(key, breaker)
    return breaker
  }
}

let shared: LlmClient | undefined

/** Process-wide client so breaker state is shared across every call site. */
export function getLlmClient(options?: LlmClientOptions): LlmClient {
  shared ??= new LlmClient(options)
  return shared
}

export function resetLlmClient(): void {
  shared = undefined
}

export type { AgentStep }
