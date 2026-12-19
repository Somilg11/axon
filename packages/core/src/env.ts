/**
 * Environment loading and validation.
 *
 * Config is validated ONCE, at process start, against a Zod schema, and the
 * process refuses to boot if it is wrong. A missing DATABASE_URL should kill
 * the container in 50ms with a clear message — not surface as an undefined
 * three hours later inside a customer's run.
 *
 * Each app declares only the slice it needs, so the ingest worker is not
 * blocked by a missing LLM key it never uses.
 */
import { z } from 'zod'
import { ConfigurationError } from './errors.js'

/**
 * `z.coerce.boolean()` is a trap: it applies JavaScript truthiness, so the
 * string "false" becomes `true` and OTEL_ENABLED=false silently enables
 * tracing. Parse the actual words instead.
 */
export const booleanString = (defaultValue = false) =>
  z
    .enum(['true', 'false', '1', '0', 'yes', 'no', ''])
    .default(defaultValue ? 'true' : 'false')
    .transform((value) => value === 'true' || value === '1' || value === 'yes')

export const baseEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  LOG_LEVEL: z.enum(['trace', 'debug', 'info', 'warn', 'error', 'fatal']).default('info'),
  OTEL_ENABLED: booleanString(false),
  OTEL_SERVICE_NAME: z.string().default('axon'),
  OTEL_EXPORTER_OTLP_ENDPOINT: z.string().url().optional(),
  SENTRY_DSN: z.string().optional(),
})

export const databaseEnvSchema = z.object({
  DATABASE_URL: z.string().url(),
})

export const redisEnvSchema = z.object({
  REDIS_URL: z.string().url(),
})

export const cryptoEnvSchema = z.object({
  MASTER_ENCRYPTION_KEY: z
    .string()
    .refine((v) => Buffer.from(v, 'base64').length === 32, 'must be a base64-encoded 32-byte key'),
  SESSION_SECRET: z.string().min(32),
})

export const llmEnvSchema = z.object({
  ANTHROPIC_API_KEY: z.string().optional(),
  OPENAI_API_KEY: z.string().optional(),
  GOOGLE_GENERATIVE_AI_API_KEY: z.string().optional(),
})

export type BaseEnv = z.infer<typeof baseEnvSchema>

/**
 * Validates `source` against `schema`, or throws a ConfigurationError listing
 * every offending variable at once — one boot, one complete answer.
 */
export function loadEnv<S extends z.ZodTypeAny>(
  schema: S,
  source: NodeJS.ProcessEnv = process.env,
): z.infer<S> {
  const parsed = schema.safeParse(source)
  if (parsed.success) return parsed.data

  const issues = parsed.error.issues
    .map((issue) => `  - ${issue.path.join('.') || '(root)'}: ${issue.message}`)
    .join('\n')
  throw new ConfigurationError(`Invalid environment configuration:\n${issues}`, {
    variables: parsed.error.issues.map((i) => i.path.join('.')),
  })
}

export const isProduction = (env: BaseEnv) => env.NODE_ENV === 'production'
export const isTest = (env: BaseEnv) => env.NODE_ENV === 'test'
