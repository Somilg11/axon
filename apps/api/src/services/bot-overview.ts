import { v1 } from '@axon/contracts'
import { tenantWhere, type TransactionClient, type TenantScope } from '@axon/db'
import { usageReport } from './bot-usage.js'

/** UTC calendar bins include today. Counts come from scoped persisted turns, without loading message text. */
export async function botOverview(
  db: TransactionClient,
  scope: Required<TenantScope>,
  now: Date,
  days: number,
) {
  const through = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1))
  const from = new Date(through.getTime() - days * 86400000)
  const [usage, rows, policies, bots, activeKeys, progressRows] = await Promise.all([
    usageReport(db, scope, from, through),
    db.$queryRaw<
      v1.bots.Overview['daily']
    >`SELECT "createdAt"::date::text AS day,count(*)::int AS messages,
 (count(*) FILTER(WHERE result->>'outcome'='answered'))::int AS answered,
 (count(*) FILTER(WHERE result->>'outcome'='handoff'))::int AS handoffs,
 (count(*) FILTER(WHERE result->>'failure'='true'))::int AS errors,
 (count(*) FILTER(WHERE source='Integration'))::int AS integration,
 (count(*) FILTER(WHERE source='Playground'))::int AS playground,
 (count(*) FILTER(WHERE source IS NULL))::int AS legacy
 FROM bot_turns WHERE "organizationId"=${scope.organizationId} AND "workspaceId"=${scope.workspaceId} AND NOT limited AND "createdAt">=${from} AND "createdAt"<${through} GROUP BY "createdAt"::date ORDER BY day`,
    db.knowledgeDocument.count({
      where: {
        ...tenantWhere(scope),
        status: 'PUBLISHED',
        effectiveFrom: { lte: now },
        OR: [{ effectiveTo: null }, { effectiveTo: { gt: now } }],
        chunks: { some: {} },
      },
    }),
    db.supportBot.count({ where: tenantWhere(scope) }),
    db.supportBot.count({
      where: { ...tenantWhere(scope), tokenHash: { not: null }, revokedAt: null },
    }),
    db.$queryRaw<{ testAnswers: number; testHandoffs: number; integration: number }[]>`SELECT
 (count(*) FILTER(WHERE source='Playground' AND result->>'outcome'='answered'))::int AS "testAnswers",
 (count(*) FILTER(WHERE source='Playground' AND result->>'outcome'='handoff'))::int AS "testHandoffs",
 (count(*) FILTER(WHERE source='Integration'))::int AS integration
 FROM bot_turns WHERE "organizationId"=${scope.organizationId} AND "workspaceId"=${scope.workspaceId} AND NOT limited`,
  ])
  const daily = Array.from({ length: days }, (_, i) => {
    const day = new Date(from.getTime() + i * 86400000).toISOString().slice(0, 10)
    return (
      rows.find((row) => row.day === day) ?? {
        day,
        messages: 0,
        answered: 0,
        handoffs: 0,
        errors: 0,
        integration: 0,
        playground: 0,
        legacy: 0,
      }
    )
  })
  return v1.bots.overview.parse({
    from: from.toISOString(),
    through: through.toISOString(),
    timezone: 'UTC',
    usage,
    daily,
    progress: { policies, bots, activeKeys, ...progressRows[0] },
  })
}
