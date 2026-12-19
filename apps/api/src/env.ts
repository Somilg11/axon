/**
 * API configuration. Validated once at boot; a bad value kills the process
 * immediately with a message naming every offending variable (§core/env).
 */
import {
  baseEnvSchema,
  cryptoEnvSchema,
  databaseEnvSchema,
  llmEnvSchema,
  loadEnv,
  redisEnvSchema,
} from '@axon/core'
import { z } from 'zod'

const apiEnvSchema = baseEnvSchema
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
      SERVICE_VERSION: z.string().default('0.0.0'),
      /** Owner connection. Migrations and seeds only — never serves a request. */
      DIRECT_DATABASE_URL: z.string().url().optional(),
    }),
  )

export type ApiEnv = z.infer<typeof apiEnvSchema>

export function loadApiEnv(source: NodeJS.ProcessEnv = process.env): ApiEnv {
  return loadEnv(apiEnvSchema, source)
}

export function corsOrigins(env: ApiEnv): string[] {
  return env.CORS_ORIGINS.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean)
}
