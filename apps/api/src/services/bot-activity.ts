import { v1 } from '@axon/contracts'
import type { TransactionClient, TenantScope } from '@axon/db'

/** One UTC window is shared by workspace activity and bot analytics. */
export function activityWindow(now: Date, days: number) {
  const through = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1))
  return { through, from: new Date(through.getTime() - days * 86400000) }
}

/** Read only UTC aggregates. Message text, customer identity and provider data never enter this response. */
export async function botActivity(
  db: TransactionClient,
  scope: Required<TenantScope>,
  now: Date,
  days: number,
) {
  const { from, through } = activityWindow(now, days)
  const daily = await activityRows(db, scope, from, through)
  return v1.bots.activity.parse({
    from: from.toISOString(),
    through: through.toISOString(),
    timezone: 'UTC',
    daily,
  })
}

/** Optional bot identity is resolved by the authorized route before this shared aggregate runs. */
export async function activityRows(
  db: TransactionClient,
  scope: Required<TenantScope>,
  from: Date,
  through: Date,
  botId?: string,
) {
  // Prisma stores these timestamp-without-timezone values in UTC.
  const rows = await db.$queryRaw<v1.bots.Analytics['daily']>`SELECT "createdAt"::date::text AS day,
    count(*)::int AS messages,
    (count(*) FILTER(WHERE result->>'outcome'='answered'))::int AS answered,
    (count(*) FILTER(WHERE result->>'outcome'='handoff'))::int AS handoffs,
    (count(*) FILTER(WHERE result->>'failure'='true'))::int AS errors
    FROM bot_turns WHERE "organizationId"=${scope.organizationId} AND "workspaceId"=${scope.workspaceId}
    AND (${botId ?? null}::text IS NULL OR "botId"=${botId ?? null})
    AND NOT limited AND "createdAt">=${from} AND "createdAt"<${through}
    GROUP BY "createdAt"::date ORDER BY day`
  const counts = new Map(rows.map((row) => [row.day, row]))
  const days = Math.round((through.getTime() - from.getTime()) / 86400000)
  return Array.from({ length: days }, (_, i) => {
    const day = new Date(from.getTime() + i * 86400000).toISOString().slice(0, 10)
    return counts.get(day) ?? { day, messages: 0, answered: 0, handoffs: 0, errors: 0 }
  })
}
