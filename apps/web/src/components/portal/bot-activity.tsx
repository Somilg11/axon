'use client'
import { SegmentedControl, PERIODS, type Period } from '@/components/kit/segmented-control'
import { StatCard } from '@/components/kit/stat-card'
import { sharePercent } from '@/lib/cascade'
import { Badge } from '@/components/ui/badge'
import { CheckCircle2, CircleAlert, Headphones, MessagesSquare } from 'lucide-react'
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

export function Activity({ path }: { path: string; botId?: string }) {
  const [days, setDays] = useState<Period>('7'),
    [inspecting, setInspecting] = useState(false)
  const { data, error, reload, pending } = useData<v1.bots.Analytics>(
    path + '/analytics?days=' + days,
  )
  const totals = data?.usage.all
  return (
    <div data-tour="bot-usage" className="space-y-4" aria-busy={pending}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl
          label="Usage period"
          value={days}
          onChange={(value) => {
            setInspecting(false)
            setDays(value)
          }}
          options={PERIODS}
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
            <StatCard
              label="Accepted messages"
              value={totals.messages}
              detail="Integration + Playground"
              icon={<MessagesSquare />}
              tone="lilac"
              series={data.daily.map((day) => day.messages)}
            />
            <StatCard
              label="Answered"
              value={totals.answered}
              detail={
                totals.messages
                  ? sharePercent(totals.answered, totals.messages) + '% of accepted messages'
                  : 'No accepted messages yet'
              }
              icon={<CheckCircle2 />}
              tone="mint"
              series={data.daily.map((day) => day.answered)}
            />
            <StatCard
              label="Handed off"
              value={totals.handoffs}
              detail="Needs human review"
              icon={<Headphones />}
              tone="peach"
              series={data.daily.map((day) => day.handoffs)}
            />
            <StatCard
              label="Recorded errors"
              value={totals.failures}
              detail="May overlap either outcome"
              icon={<CircleAlert />}
              tone="rose"
              series={data.daily.map((day) => day.errors)}
            />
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
