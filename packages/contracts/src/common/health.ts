import { z } from 'zod'

/**
 * Liveness vs readiness, kept distinct on purpose.
 *  - liveness  : is the process wedged? Kubernetes restarts on failure.
 *  - readiness : can it serve? Failure removes it from the load balancer but
 *                does NOT restart it — a database blip must not cascade into a
 *                restart storm.
 */
export const dependencyHealth = z.object({
  name: z.string(),
  status: z.enum(['up', 'down', 'degraded']),
  latencyMs: z.number().optional(),
  error: z.string().optional(),
})

export const healthResponse = z.object({
  status: z.enum(['ok', 'degraded', 'down']),
  service: z.string(),
  version: z.string(),
  uptimeSeconds: z.number(),
  dependencies: z.array(dependencyHealth),
})

export type HealthResponse = z.infer<typeof healthResponse>
export type DependencyHealth = z.infer<typeof dependencyHealth>
