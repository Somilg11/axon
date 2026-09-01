/**
 * Tracing bootstrap. MUST be the first import in the entrypoint.
 *
 * OpenTelemetry works by monkey-patching modules (`http`, `pg`, `ioredis`) as
 * they are required. Patching after a module has been imported does nothing —
 * the already-resolved reference is the unpatched one — so a `startTracing()`
 * call inside `main()` produces a process that looks instrumented and emits no
 * spans. ESM evaluates imports in source order, which makes importing this
 * module first the mechanism that gets the ordering right.
 */
import { loadEnv, baseEnvSchema } from '@axon/core'
import { startTracing } from '@axon/telemetry'

const env = loadEnv(baseEnvSchema)

startTracing({
  serviceName: 'axon-orchestrator',
  serviceVersion: process.env.SERVICE_VERSION ?? '0.0.0',
  endpoint: env.OTEL_EXPORTER_OTLP_ENDPOINT,
  enabled: env.OTEL_ENABLED,
})
