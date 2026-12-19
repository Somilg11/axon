'use client'
import { Choice } from '@/components/ui/choice'
import { Badge } from '@/components/ui/badge'
import { CheckCircle2, TriangleAlert, CircleAlert, MessagesSquare } from 'lucide-react'
import { useState } from 'react'

import type { v1 } from '@axon/contracts'
import { Panel } from '@axon/ui'
import { Button } from '@/components/ui/button'

import { useData } from './data'

import { DataError, UsageSkeleton } from './states'
import { DailyBars } from './daily-bars'
import { BotRecent } from './bot-recent'
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from '@/components/ui/sheet'
import styles from './workspace.module.css'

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
export function Activity({ path }: { path: string; botId?: string }) {
  const [days, setDays] = useState('7'),
    [inspecting, setInspecting] = useState(false)
  const { data, error, reload, pending } = useData<v1.bots.Analytics>(
    path + '/analytics?days=' + days,
  )
  const totals = data?.usage.all
  return (
    <div data-tour="bot-usage" className="space-y-4" aria-busy={pending}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Choice
          workspace
          label="Usage period"
          value={days}
          onChange={(value) => {
            setInspecting(false)
            setDays(value)
          }}
          className="w-48"
          options={[
            { value: '1', label: 'Today · UTC' },
            { value: '7', label: 'Last 7 UTC days' },
            { value: '30', label: 'Last 30 UTC days' },
          ]}
        />
        <div className="text-muted-foreground flex items-center gap-3 text-xs">
          <span>{pending && data ? 'Refreshing saved activity…' : 'UTC · Includes today'}</span>
          <Button variant="outline" size="sm" onClick={reload} disabled={pending}>
            Refresh usage
          </Button>
        </div>
      </div>
      {error ? (
        <div className="min-h-[840px]">
          <DataError message={error} retry={reload} />
        </div>
      ) : !data || !totals ? (
        <UsageSkeleton />
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-3 xl:grid-cols-4" data-usage-kpis>
            {[
              {
                label: 'Accepted messages',
                value: totals.messages,
                detail: 'Integration + Playground',
                Icon: MessagesSquare,
                color: 'text-cyan-300',
              },
              {
                label: 'Answered',
                value: totals.answered,
                detail: totals.messages
                  ? Math.round((totals.answered / totals.messages) * 100) + '% of accepted messages'
                  : 'No accepted messages yet',
                Icon: CheckCircle2,
                color: 'text-emerald-300',
              },
              {
                label: 'Handed off',
                value: totals.handoffs,
                detail: 'Needs human review',
                Icon: TriangleAlert,
                color: 'text-amber-300',
              },
              {
                label: 'Recorded errors',
                value: totals.failures,
                detail: 'May overlap either outcome',
                Icon: CircleAlert,
                color: 'text-red-300',
              },
            ].map(({ label, value, detail, Icon, color }) => (
              <div className="surface p-4" key={label}>
                <dt className="text-muted-foreground flex items-center gap-2 text-xs">
                  <Icon className={color} size={14} />
                  {label}
                </dt>
                <dd className="mt-3 text-2xl font-medium tabular-nums">{value.toLocaleString()}</dd>
                <p className="text-muted-foreground mt-1 text-[11px]">{detail}</p>
              </div>
            ))}
          </dl>
          <Panel title="Daily outcomes">
            <DailyBars rows={data.daily} />
          </Panel>
          <div className="grid min-w-0 items-start gap-4 lg:grid-cols-2 [&>*]:min-w-0">
            <Panel title="Traffic and reliability">
              <div className="min-h-[220px]">
                <dl className="divide-border divide-y text-xs">
                  {data.usage.groups.map((group) => (
                    <div
                      key={group.source}
                      className="flex items-center justify-between gap-2 py-3"
                    >
                      <dt>
                        <Badge variant="outline">
                          {group.source === 'Playground' ? 'Playground · test' : group.source}
                        </Badge>
                      </dt>
                      <dd className="tabular-nums">{group.messages.toLocaleString()} accepted</dd>
                    </div>
                  ))}
                  {[
                    [
                      'Median response',
                      data.median === null ? 'Unavailable' : data.median.toLocaleString() + ' ms',
                    ],
                    ['Rate-limited requests', totals.limited],
                    ['Quota deferrals', totals.quota],
                  ].map(([label, value]) => (
                    <div className="flex items-center justify-between gap-3 py-3" key={label}>
                      <dt className="text-muted-foreground">{label}</dt>
                      <dd className="tabular-nums">{value}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            </Panel>
            <Panel title="Provider usage">
              <dl className="divide-border min-h-[220px] divide-y text-xs">
                {[
                  ['Model attempts', fmt(totals.attempts)],
                  ['Recorded fallbacks', fmt(totals.fallbacks)],
                  ['Input / output tokens', fmt(totals.input) + ' / ' + fmt(totals.output)],
                  ['Total provider tokens', fmt(totals.total)],
                  ['Estimated provider cost · USD', money(totals.usd)],
                ].map(([label, value]) => (
                  <div className="flex items-center justify-between gap-3 py-3" key={label}>
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd className="text-right tabular-nums">{value}</dd>
                  </div>
                ))}
              </dl>
            </Panel>
          </div>
          <p className="text-muted-foreground text-xs leading-5">
            {data.from.slice(0, 10)} – {data.daily.at(-1)?.day} · UTC. Accepted messages include
            test traffic. Rate limits are distinct blocked requests outside accepted totals. Errors
            and quota deferrals may overlap outcomes. Missing provider usage or prices remain
            unavailable; no hosted call means zero. Provider cost is an estimate, with no charges
            here.
          </p>
          <section className="surface flex min-h-[104px] flex-wrap items-center justify-between gap-3 p-4">
            <div>
              <h2 className="text-sm font-medium">Saved conversations</h2>
              <p className="text-muted-foreground mt-1 text-xs">
                Review answers, citations and actual provider/model details in an inspector.
              </p>
            </div>
            <Button variant="outline" onClick={() => setInspecting(true)}>
              Open recent conversations
            </Button>
          </section>
          <Sheet open={inspecting} onOpenChange={setInspecting}>
            <SheetContent className={styles.overlay + ' w-full overflow-y-auto p-5 sm:max-w-xl'}>
              <SheetHeader className="p-0">
                <SheetTitle>Saved conversations</SheetTitle>
                <SheetDescription>
                  Read-only history for this bot and selected UTC window.
                </SheetDescription>
              </SheetHeader>
              {inspecting && (
                <BotRecent
                  path={path}
                  days={Number(days)}
                  from={data.from}
                  through={data.through}
                />
              )}
            </SheetContent>
          </Sheet>
        </>
      )}
    </div>
  )
}
const fmt = (value: number | null) => (value === null ? 'Unavailable' : value.toLocaleString())
const money = (value: number | null) =>
  value === null ? 'Unavailable' : value === 0 ? '$0' : '$' + value.toFixed(6)
