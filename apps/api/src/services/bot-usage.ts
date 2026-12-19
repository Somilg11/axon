import { v1 } from '@axon/contracts'
import { type TransactionClient, type TenantScope, tenantWhere } from '@axon/db'
type Totals = v1.bots.Usage['all']
const empty = (): Totals => ({
  messages: 0,
  answered: 0,
  handoffs: 0,
  failures: 0,
  limited: 0,
  quota: 0,
  attempts: 0,
  fallbacks: 0,
  input: 0,
  output: 0,
  total: 0,
  usd: 0,
})
type Fact = {
  botId: string
  source: string | null
  limited: boolean
  attempts: unknown
  outcome: string
  failure: boolean
  quota: boolean
}
/** Sum append-only facts. A missing value makes the associated total unknown. */
export function addUsage(t: Totals, row: Fact) {
  if (row.limited) {
    t.limited++
    return
  }
  t.messages++
  if (row.outcome === 'answered') t.answered++
  else t.handoffs++
  if (row.failure) t.failures++
  if (row.quota) t.quota++
  if (row.attempts === null) {
    t.attempts = t.input = t.output = t.total = t.usd = null
    return
  }
  for (const a of v1.bots.attempt.array().parse(row.attempts)) {
    if (t.attempts !== null) t.attempts++
    if (a.fallback) t.fallbacks++
    for (const key of ['input', 'output', 'total', 'usd'] as const) {
      const value = t[key],
        more = a[key]
      t[key] = value === null || more === null ? null : value + more
    }
  }
}
/** Retrieve measurement fields only. Customer questions stay out of the workspace rollup. */
export async function usageReport(
  db: TransactionClient,
  scope: Required<TenantScope>,
  since: Date,
  until = new Date('9999-12-31T00:00:00.000Z'),
  botId?: string,
) {
  const bots = await db.supportBot.findMany({
    where: { ...tenantWhere(scope), ...(botId ? { id: botId } : {}) },
    select: { id: true, name: true },
  })
  const facts = await db.$queryRaw<
    Fact[]
  >`SELECT "botId",source,limited,attempts,result->>'outcome' AS outcome,(result->>'failure')::boolean AS failure,(result->>'quota')::boolean AS quota FROM bot_turns WHERE "organizationId"=${scope.organizationId} AND "workspaceId"=${scope.workspaceId} AND (${botId ?? null}::text IS NULL OR "botId"=${botId ?? null}) AND "createdAt">=${since} AND "createdAt"<${until}`
  const all = empty()
  const groups = new Map<string, v1.bots.Usage['groups'][number]>()
  for (const b of bots)
    for (const source of ['Integration', 'Playground'])
      groups.set(b.id + source, { ...empty(), botId: b.id, name: b.name, source })
  for (const row of facts) {
    const source = row.source ?? 'Legacy'
    const key = row.botId + source
    const group = groups.get(key) ?? {
      ...empty(),
      botId: row.botId,
      name: bots.find((b) => b.id === row.botId)?.name ?? 'Unknown',
      source,
    }
    addUsage(group, row)
    addUsage(all, row)
    groups.set(key, group)
  }
  return { all, groups: [...groups.values()] }
}
