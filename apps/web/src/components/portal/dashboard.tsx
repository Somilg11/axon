'use client'
import { useState } from 'react'
import Link from 'next/link'
import type { v1 } from '@axon/contracts'
import { ArrowUpRight, MessagesSquare, CheckCircle2, Headphones, CircleAlert } from 'lucide-react'
import { Panel } from '@axon/ui'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { SegmentedControl, PERIODS, type Period } from '@/components/kit/segmented-control'
import { StatCard } from '@/components/kit/stat-card'
import { sharePercent } from '@/lib/cascade'
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from '@/components/ui/table'
import { useData } from './data'
import { DataError, DashboardSkeleton } from './states'
import { PageHeading } from './page-heading'
import { botPath } from '@/lib/bot-routes'
import { SetupGuide } from './get-started'
import { BotCharts } from './overview-charts'

export function Dashboard() {
  const [days, setDays] = useState<Period>('7')
  const { data, error, reload, pending } = useData<v1.bots.Overview>('/bots/overview?days=' + days)
  const totals = data?.usage.all
  return (
    <div className="workspace-page space-y-4" aria-busy={pending}>
      <PageHeading
        title="Overview"
        description="Support bot activity in this workspace."
        action={
          <div className="flex gap-2">
            <Button asChild>
              <Link href="/bots">
                Open bots <ArrowUpRight size={14} />
              </Link>
            </Button>
          </div>
        }
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl
          label="Overview period"
          value={days}
          onChange={setDays}
          options={PERIODS}
        />
        <span className="text-muted-foreground text-xs">
          UTC · Includes today{' '}
          <Button variant="ghost" size="sm" onClick={reload} disabled={pending}>
            {pending && data ? 'Refreshing…' : 'Refresh'}
          </Button>
        </span>
      </div>
      {error ? (
        <DataError message={error} retry={reload} />
      ) : !data || !totals ? (
        <DashboardSkeleton />
      ) : (
        <>
          <SetupGuide progress={data.progress} />
          <dl className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            <StatCard
              label="Messages"
              value={totals.messages}
              detail="App and Playground"
              icon={<MessagesSquare />}
              tone="lilac"
              series={data.daily.map((day) => day.messages)}
            />
            <StatCard
              label="Answered"
              value={totals.answered}
              detail={sharePercent(totals.answered, totals.messages) + '% of messages'}
              icon={<CheckCircle2 />}
              tone="mint"
              series={data.daily.map((day) => day.answered)}
            />
            <StatCard
              label="Handed off"
              value={totals.handoffs}
              detail={sharePercent(totals.handoffs, totals.messages) + '% of messages'}
              icon={<Headphones />}
              tone="peach"
              series={data.daily.map((day) => day.handoffs)}
            />
            <StatCard
              label="Errors"
              value={totals.failures}
              detail="Can overlap an outcome"
              icon={<CircleAlert />}
              tone="rose"
              series={data.daily.map((day) => day.errors)}
            />
          </dl>
          <BotCharts data={data} />
          <Panel title="Traffic and provider usage">
            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <p className="text-muted-foreground text-xs">Model attempts</p>
                <p className="mt-1 font-medium">
                  {totals.attempts === null ? 'Unavailable' : totals.attempts.toLocaleString()}
                </p>
              </div>
              <div>
                <p className="text-muted-foreground text-xs">Provider-reported tokens</p>
                <p className="mt-1 font-medium">
                  {totals.total === null ? 'Unavailable' : totals.total.toLocaleString()}
                </p>
              </div>
              <div>
                <p className="text-muted-foreground text-xs">Estimated provider cost · USD</p>
                <p className="mt-1 font-medium">
                  {totals.usd === null
                    ? 'Unavailable'
                    : totals.usd === 0
                      ? '$0'
                      : '$' + totals.usd.toFixed(6)}
                </p>
              </div>
            </div>
            <details className="text-muted-foreground mt-4 text-xs leading-5">
              <summary className="cursor-pointer py-1">How these are counted</summary>
              Messages include Playground tests and Integration traffic. Errors overlap outcomes and
              include local answers after provider issues. {totals.limited} distinct requests were
              rate limited, outside accepted message totals. {totals.quota} provider quota
              deferrals. No hosted call means zero tokens. Missing historical usage or rates stay
              unavailable. Cost is an estimate, with no charges here.
            </details>
          </Panel>
          <Panel title="Bots and traffic sources">
            {data.usage.groups.length ? (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Bot</TableHead>
                    <TableHead>Source</TableHead>
                    <TableHead className="text-right">Messages</TableHead>
                    <TableHead className="text-right">Answered</TableHead>
                    <TableHead className="text-right">Handoffs</TableHead>
                    <TableHead className="text-right">Errors</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.usage.groups.map((row) => (
                    <TableRow key={row.botId + row.source}>
                      <TableCell>
                        <Link
                          className="font-medium underline-offset-4 hover:underline"
                          href={botPath(row.botId, 'usage')}
                        >
                          {row.name}
                        </Link>
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline">
                          {row.source === 'Playground' ? 'Playground · test' : row.source}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{row.messages}</TableCell>
                      <TableCell className="text-right tabular-nums">{row.answered}</TableCell>
                      <TableCell className="text-right tabular-nums">{row.handoffs}</TableCell>
                      <TableCell className="text-right tabular-nums">{row.failures}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : (
              <p className="text-muted-foreground text-xs">
                No bots yet. Publish your FAQ in Knowledge, then create a bot.
              </p>
            )}
          </Panel>
        </>
      )}
    </div>
  )
}
