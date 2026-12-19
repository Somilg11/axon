'use client'
import { useState } from 'react'
import Link from 'next/link'
import type { v1 } from '@axon/contracts'
import {
  ArrowUpRight,
  MessagesSquare,
  CheckCircle2,
  TriangleAlert,
  CircleAlert,
} from 'lucide-react'
import { Panel } from '@axon/ui'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Choice } from '@/components/ui/choice'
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
import { TourLauncher } from './workspace-tour'
import { BotCharts } from './overview-charts'

export function Dashboard() {
  const [days, setDays] = useState('7')
  const { data, error, reload, pending } = useData<v1.bots.Overview>('/bots/overview?days=' + days)
  const totals = data?.usage.all
  return (
    <div className="workspace-page space-y-4" aria-busy={pending}>
      <PageHeading
        title="Overview"
        description="Support bot activity in this workspace."
        action={
          <div className="flex gap-2">
            <TourLauncher />
            <Button asChild>
              <Link href="/bots">
                Open bots <ArrowUpRight size={14} />
              </Link>
            </Button>
          </div>
        }
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Choice
          workspace
          label="Overview period"
          value={days}
          onChange={setDays}
          className="w-44"
          options={[
            { value: '1', label: 'Today · UTC' },
            { value: '7', label: 'Last 7 calendar days' },
            { value: '30', label: 'Last 30 calendar days' },
          ]}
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
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            {[
              {
                label: 'Messages',
                value: totals.messages,
                Icon: MessagesSquare,
                color: 'text-cyan-300',
              },
              {
                label: 'Answered',
                value: totals.answered,
                Icon: CheckCircle2,
                color: 'text-emerald-300',
              },
              {
                label: 'Handed off',
                value: totals.handoffs,
                Icon: TriangleAlert,
                color: 'text-amber-300',
              },
              { label: 'Errors', value: totals.failures, Icon: CircleAlert, color: 'text-red-300' },
            ].map(({ label, value, Icon, color }) => (
              <section key={label} className="surface p-4">
                <div className="text-muted-foreground flex items-center gap-2 text-xs">
                  <Icon size={14} className={color} />
                  {label}
                </div>
                <p className="mt-3 text-2xl font-medium tabular-nums">{value.toLocaleString()}</p>
              </section>
            ))}
          </div>
          <section className="surface flex min-h-[78px] flex-wrap items-center justify-between gap-3 p-4">
            <div>
              <h2 className="font-medium">
                {totals.messages
                  ? 'Saved activity in this workspace'
                  : 'No messages in this period'}
              </h2>
              <p className="text-muted-foreground mt-1 text-xs">
                {totals.messages
                  ? 'Counts include Playground tests and Integration traffic.'
                  : 'Start with your FAQ, then test an answer and a handoff.'}
              </p>
            </div>
            <Button asChild variant="outline">
              <Link href="/knowledge">Open knowledge</Link>
            </Button>
          </section>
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
            <p className="text-muted-foreground mt-3 text-xs leading-5">
              Messages include Playground tests and Integration traffic. Errors overlap outcomes and
              include local answers after provider issues. {totals.limited} distinct requests were
              rate limited, outside accepted message totals. {totals.quota} provider quota
              deferrals. No hosted call means zero tokens. Missing historical usage or rates stay
              unavailable. Cost is an estimate, with no charges here.
            </p>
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
