'use client'
import { Choice } from '@/components/ui/choice'
import { Badge } from '@/components/ui/badge'
import { CheckCircle2, TriangleAlert, ChartNoAxesColumn } from 'lucide-react'
import { useState } from 'react'

import type { v1 } from '@axon/contracts'
import { Panel } from '@axon/ui'
import { Button } from '@/components/ui/button'

import { useData } from './data'

import { DataError, ListSkeleton } from './states'

export function Outcome({ result: r }: { result: v1.bots.Result }) {
  return (
    <div className="border-border/60 bg-muted/20 mt-2 space-y-2 rounded-lg border p-3 [overflow-wrap:anywhere]">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <Badge variant={r.failure ? 'danger' : r.outcome === 'answered' ? 'success' : 'warning'}>
          {r.outcome === 'answered' ? <CheckCircle2 size={12} /> : <TriangleAlert size={12} />}{' '}
          {r.outcome === 'answered' ? 'Answered' : 'Human review'}
        </Badge>
        <span className="text-muted-foreground">{r.reason}</span>
      </div>
      <p>{r.answer}</p>
      {r.citations.map((c) => (
        <details key={c.chunk}>
          <summary className="cursor-pointer text-xs underline">{c.title} · Source</summary>
          <blockquote>{c.excerpt}</blockquote>
          <small>
            Version {c.version} · Passage {c.chunk}
          </small>
        </details>
      ))}
      <p className="text-muted-foreground text-xs">
        {r.lookup} · {r.provider}
      </p>
    </div>
  )
}
export function Activity({ path }: { path: string }) {
  const [days, set] = useState('7')
  const { data, error, reload } = useData<v1.bots.Report>(path + '/report?days=' + days)
  const usage = useData<v1.bots.Usage>('/bots/usage?days=' + days)
  if (usage.error) return <DataError message={usage.error} retry={usage.reload} />
  if (error) return <DataError message={error} retry={reload} />
  if (!data || !usage.data) return <ListSkeleton />
  const groups = new Map<string, typeof data.recent>()
  for (const row of data.recent) groups.set(row.session, [...(groups.get(row.session) ?? []), row])
  return (
    <Panel title="Usage · selected bot">
      <div className="mb-4 flex items-center justify-between gap-2">
        <Choice
          workspace
          label="Activity period"
          value={days}
          onChange={set}
          className="w-40"
          options={[1, 7, 30].map((n) => ({
            value: String(n),
            label: n === 1 ? 'Last 24 hours' : 'Last ' + n + ' days',
          }))}
        />
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            reload()
            usage.reload()
          }}
        >
          Refresh
        </Button>
      </div>
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {Object.entries({
          Messages: data.messages,
          Answered: data.answered,
          'Handed off': data.handoffs,
          Failures: data.failures,
          'Quota deferrals': data.quota,
          'Median time': data.median === null ? '—' : data.median + ' ms',
        }).map(([k, v]) => (
          <div className="bg-muted/50 rounded-lg p-3" key={k}>
            <dt className="text-muted-foreground text-xs">{k}</dt>
            <dd className="mt-1 text-base font-medium tabular-nums">{v}</dd>
          </div>
        ))}
      </dl>
      <p className="text-muted-foreground my-4 text-xs leading-5">
        Unique app and test messages. Failures and quota deferrals can include local answers. Time
        measures server processing.
      </p>
      <Breakdown data={usage.data} />
      <h2 className="font-semibold">Recent conversations · latest 50 messages</h2>
      {!data.messages && <p>No messages in this period. Try the playground.</p>}
      {[...groups].map(([id, rows]) => (
        <details className="border-b py-3" key={id}>
          <summary className="cursor-pointer [overflow-wrap:anywhere]">
            {rows[0]?.source} · {rows[0]?.question} ·{' '}
            {rows[0]?.result.outcome === 'answered' ? 'Answered' : 'Human review'}{' '}
            <small>
              {rows.length} message{rows.length === 1 ? '' : 's'}
            </small>
          </summary>
          {[...rows].reverse().map((row) => (
            <article className="my-4 [overflow-wrap:anywhere]" key={row.id}>
              <small>{new Date(row.at).toLocaleString()}</small>
              <p>{row.question}</p>
              <Outcome result={row.result} />
              {row.attempts === null ? (
                <small>Attempt history unavailable</small>
              ) : row.attempts.length === 0 ? (
                <small>No model calls · 0 tokens</small>
              ) : (
                row.attempts.map((a, index) => (
                  <div key={index} className="mt-2 text-xs leading-5">
                    {a.fallback ? 'Fallback' : 'Primary'} · {a.provider} / {a.model} · {a.status}
                    <br />
                    Input {fmt(a.input)} · Output {fmt(a.output)} · Total {fmt(a.total)}
                    <br />
                    Estimated provider cost {money(a.usd)} {a.rateCard && ' · Rates ' + a.rateCard}
                  </div>
                ))
              )}
            </article>
          ))}
        </details>
      ))}
    </Panel>
  )
}

const fmt = (n: number | null) => (n === null ? 'Unavailable' : n.toLocaleString())
const money = (usd: number | null) =>
  usd === null ? 'Unavailable' : usd === 0 ? '$0' : '$' + usd.toFixed(8)
function Breakdown({ data }: { data: v1.bots.Usage }) {
  const { all, groups } = data
  const legacy = groups.filter((row) => row.source === 'Legacy').reduce((n, g) => n + g.messages, 0)
  const current = groups.filter((row) => row.source !== 'Legacy')
  const tests = current
    .filter((row) => row.source === 'Playground')
    .reduce((n, g) => n + g.messages, 0)
  const integration = current
    .filter((row) => row.source === 'Integration')
    .reduce((n, g) => n + g.messages, 0)
  const attempts = current.reduce((n, g) => n + (g.attempts ?? 0), 0)
  return (
    <section className="my-6 space-y-3 border-y py-4">
      <h2 className="flex items-center gap-2 font-medium">
        <ChartNoAxesColumn size={14} className="text-teal-300" />
        Workspace usage · all bots
      </h2>
      <div className="grid gap-2 sm:grid-cols-2">
        <p className="rounded-lg border p-3">
          Customer questions
          <br />
          <strong className="text-lg">{integration}</strong>
        </p>
        <p className="rounded-lg border p-3">
          Playground tests
          <br />
          <strong className="text-lg">{tests}</strong>
        </p>
      </div>
      {legacy > 0 && (
        <p className="text-muted-foreground text-xs leading-5">
          {legacy} older messages have no source or usage records. Since metering began, {attempts}{' '}
          provider attempts were recorded{attempts === 0 ? ' · 0 tokens · $0' : ''}.
        </p>
      )}
      <p>
        {all.messages} accepted · {all.answered} answered · {all.handoffs} handed off ·{' '}
        {all.failures} failures · {all.limited} rate limited
      </p>
      <p>
        {fmt(all.attempts)} provider attempts · {all.fallbacks} recorded fallbacks
        <br />
        Tokens · {fmt(all.input)} input / {fmt(all.output)} output / {fmt(all.total)} total
        <br />
        Estimated provider cost · {money(all.usd)}
      </p>
      <p className="text-muted-foreground text-xs leading-5">
        Includes tests. Rate limits count distinct blocked requests outside accepted totals. Each
        provider call counts once, including fallback. Missing usage or rates leave totals
        unavailable. Estimates are provider costs only. No charges.
      </p>
      {groups.map((g) => (
        <details
          key={g.botId + g.source}
          className="border-border/60 rounded-md border p-3 text-xs [overflow-wrap:anywhere]"
        >
          <summary className="cursor-pointer font-medium">
            {g.name} · {g.source} · {g.messages}{' '}
            {g.source === 'Playground' ? 'test' : g.source === 'Legacy' ? 'message' : 'question'}
            {g.messages === 1 ? '' : 's'}
          </summary>
          <p className="mt-2 leading-5">
            {g.answered} answered · {g.handoffs} handed off · {g.failures} failures · {g.limited}{' '}
            rate limited · {g.quota} quota deferrals
            <br />
            {fmt(g.attempts)} provider attempts · {g.fallbacks} recorded fallbacks
            <br />
            Input {fmt(g.input)} · Output {fmt(g.output)} · Total {fmt(g.total)}
            <br />
            Estimated provider cost {money(g.usd)}
          </p>
        </details>
      ))}
    </section>
  )
}
