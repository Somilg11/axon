import type { PrismaClient } from '@prisma/client'
import type { DependencyHealth } from '@axon/contracts'

/**
 * Readiness probe for Postgres. Deliberately `SELECT 1` and nothing else:
 * a readiness check that runs a real query measures the query, not the
 * connection, and starts failing for reasons that should not drain a pod.
 */
export async function checkDatabaseHealth(
  prisma: PrismaClient,
  timeoutMs = 2_000,
): Promise<DependencyHealth> {
  const startedAt = Date.now()
  try {
    await Promise.race([
      prisma.$queryRaw`SELECT 1`,
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), timeoutMs)),
    ])
    return { name: 'postgres', status: 'up', latencyMs: Date.now() - startedAt }
  } catch (error) {
    return {
      name: 'postgres',
      status: 'down',
      latencyMs: Date.now() - startedAt,
      error: error instanceof Error ? error.message : 'unknown',
    }
  }
}
