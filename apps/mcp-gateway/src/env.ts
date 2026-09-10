import {
  baseEnvSchema,
  cryptoEnvSchema,
  databaseEnvSchema,
  loadEnv,
  redisEnvSchema,
} from '@axon/core'
import { z } from 'zod'

const gatewayEnvSchema = baseEnvSchema
  .merge(databaseEnvSchema)
  .merge(redisEnvSchema)
  .merge(cryptoEnvSchema)
  .merge(
    z.object({
      MCP_GATEWAY_PORT: z.coerce.number().int().min(1).max(65535).default(4010),
      MCP_GATEWAY_HOST: z.string().default('0.0.0.0'),
      SERVICE_VERSION: z.string().default('0.0.0'),
      DIRECT_DATABASE_URL: z.string().url().optional(),
    }),
  )

export type GatewayEnv = z.infer<typeof gatewayEnvSchema>

export function loadGatewayEnv(source: NodeJS.ProcessEnv = process.env): GatewayEnv {
  return loadEnv(gatewayEnvSchema, source)
}
