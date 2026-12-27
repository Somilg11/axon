/**
 * API configuration. Validated once at boot; a bad value kills the process
 * immediately with a message naming every offending variable (§core/env).
 */
import {
  baseEnvSchema,
  booleanString,
  cryptoEnvSchema,
  databaseEnvSchema,
  llmEnvSchema,
  loadEnv,
  redisEnvSchema,
} from '@axon/core'
import { z } from 'zod'

/** Values published in .env.example. Safe on a laptop, public knowledge anywhere else. */
const PUBLISHED_SECRETS = new Set([
  'ZGV2LW9ubHktbWFzdGVyLWtleS0zMi1ieXRlcy1YWFg=',
  'dev-only-session-secret-change-me-32ch',
])

const apiEnvObject = baseEnvSchema
  .merge(databaseEnvSchema)
  .merge(redisEnvSchema)
  .merge(llmEnvSchema)
  .merge(cryptoEnvSchema)
  .merge(
    z.object({
      API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
      API_HOST: z.string().default('0.0.0.0'),
      CORS_ORIGINS: z.string().default('http://localhost:3000'),
      RATE_LIMIT_MAX: z.coerce.number().int().default(300),
      RATE_LIMIT_WINDOW_MS: z.coerce.number().int().default(60_000),
      /**
       * Which peers may set X-Forwarded-For, as proxy-addr names or CIDRs.
       * Trusting every peer would let any caller pick the address that login and
       * signup throttling is keyed on, so the default is the local host only.
       */
      TRUST_PROXY: z.string().min(1).default('loopback'),
      /** Unset means open in development and closed in production: signup has no email verification. */
      AXON_SIGNUP_ENABLED: z.preprocess((v) => v || undefined, booleanString().optional()),
      /** Bearer token for /metrics. In production the route does not exist without one. */
      METRICS_TOKEN: z.string().min(24).optional(),
      SERVICE_VERSION: z.string().default('0.0.0'),
      /** Owner connection. Migrations and seeds only — never serves a request. */
      DIRECT_DATABASE_URL: z.string().url().optional(),
    }),
  )

/** Refuse to boot in production on credentials anyone can read in this repository. */
const apiEnvSchema = apiEnvObject.superRefine((env, context) => {
  if (env.NODE_ENV !== 'production') return
  const reject = (path: string, message: string) =>
    context.addIssue({ code: z.ZodIssueCode.custom, path: [path], message })

  for (const name of ['MASTER_ENCRYPTION_KEY', 'SESSION_SECRET'] as const)
    if (PUBLISHED_SECRETS.has(env[name]))
      reject(name, 'is the published development value; generate a new one')

  const { username, password } = new URL(env.DATABASE_URL)
  if (username === 'axon_app' && password === 'axon_app')
    reject('DATABASE_URL', 'uses the default axon_app password; rotate it')
})

export type ApiEnv = z.infer<typeof apiEnvSchema>

export function loadApiEnv(source: NodeJS.ProcessEnv = process.env): ApiEnv {
  return loadEnv(apiEnvSchema, source)
}

export function signupEnabled(env: ApiEnv): boolean {
  return env.AXON_SIGNUP_ENABLED ?? env.NODE_ENV !== 'production'
}

export function corsOrigins(env: ApiEnv): string[] {
  return env.CORS_ORIGINS.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean)
}
