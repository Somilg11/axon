'use client'

import Link from 'next/link'
import { ArrowRight, ArrowUpRight } from 'lucide-react'
import type { v1 } from '@axon/contracts'
import { StatusPill } from '@axon/ui'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Skeleton } from '@/components/ui/skeleton'
import { PixelWave } from '@/components/marketing/pixel-wave'
import { TrazoIcon, type DrawingName } from '@/components/marketing/trazo-icon'
import { useSession } from './session'
import { useData, type Page } from './data'
import { DataError, DashboardSkeleton, ListSkeleton } from './states'
import styles from './workspace.module.css'

/** Metrics, queue rows, and activity are authorized API data, never simulated performance claims. */
export function Dashboard() {
  const { workspaceName } = useSession()
  const { data, error, reload } = useData<v1.runs.Dashboard>('/dashboard')
  const queue = useData<Page<v1.runs.Ticket>>('/tickets?limit=5&status=OPEN')
  const activity = useData<Page<v1.runs.Run>>('/runs?limit=5')
  const tickets = data?.conversations.reduce((sum, item) => sum + item.count, 0) ?? 0
  const open =
    data?.conversations
      .filter((item) => !['RESOLVED', 'CLOSED'].includes(item.status))
      .reduce((sum, item) => sum + item.count, 0) ?? 0
  const complete = data?.runs.find((item) => item.status === 'SHADOW_COMPLETE')?.count ?? 0
  const metrics: Array<{ title: string; value: number; href: string; drawing: DrawingName }> = [
    { title: 'Conversations', value: tickets, href: '/conversations', drawing: 'conversation' },
    {
      title: 'Open issues',
      value: open,
      href: '/conversations?status=OPEN',
      drawing: 'investigate',
    },
    {
      title: 'SLA risk · next hour',
      value: data?.slaRisk ?? 0,
      href: '/conversations?slaRisk=true',
      drawing: 'spark',
    },
    {
      title: 'Shadow runs complete',
      value: complete,
      href: '/runs?status=SHADOW_COMPLETE',
      drawing: 'check',
    },
  ]
  if (!data && !error) return <DashboardSkeleton />
  return (
    <div className="mx-auto max-w-[1320px] p-4 sm:p-6 xl:p-8">
      <header className="mb-7 flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-muted-foreground mb-2 text-xs">{workspaceName} / overview</p>
          <h1 className="text-2xl font-semibold tracking-[-0.04em]">Your support, in sync.</h1>
          <p className="text-muted-foreground mt-2 text-[13px]">
            The queue, the evidence, and what needs your attention.
          </p>
        </div>
        <Button asChild variant="outline" className="border-purple-400/25">
          <Link href="/conversations">
            Open the queue
            <ArrowUpRight />
          </Link>
        </Button>
      </header>
      {error && <DataError message={error} retry={reload} />}
      <div className={styles.hero}>
        <PixelWave className={styles.heroPixels} variant="field" />
        <div className="relative flex items-center justify-between gap-5">
          <div className="max-w-xl">
            <p className={styles.welcome}>A clearer picture of every issue.</p>
            <p className="text-muted-foreground mt-2 max-w-lg text-xs leading-6">
              Start a shadow investigation from a conversation. Review the records behind the
              recommendation before your team takes the next step.
            </p>
            <Button asChild variant="link" className="mt-3 h-auto px-0 text-purple-300">
              <Link href="/conversations">
                Find a conversation
                <ArrowRight />
              </Link>
            </Button>
          </div>
          <TrazoIcon name="human" size={80} rotate={-7} className="hidden shrink-0 sm:block" />
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {metrics.map((metric) => (
          <Link key={metric.title} href={metric.href as '/conversations'} className={styles.metric}>
            <div className="flex items-center justify-between">
              <TrazoIcon name={metric.drawing} size={32} rotate={-5} />
              <ArrowUpRight size={13} className="text-muted-foreground" />
            </div>
            <p className="mt-5 text-3xl font-medium tabular-nums tracking-tight">
              {data ? metric.value : '…'}
            </p>
            <p className="text-muted-foreground mt-1.5 text-xs">{metric.title}</p>
          </Link>
        ))}
      </div>
      <div className="mt-6 grid items-start gap-4 xl:grid-cols-[minmax(0,1.65fr)_minmax(280px,1fr)]">
        <Card className="min-w-0 border-[#28232f] bg-[#0d0b11]">
          <CardHeader className="border-border flex-row items-center justify-between gap-3 border-b py-4">
            <div>
              <CardTitle>In the queue</CardTitle>
              <CardDescription className="mt-1.5 text-xs">
                Recent open conversations
              </CardDescription>
            </div>
            <Button asChild variant="ghost" size="sm">
              <Link href="/conversations?status=OPEN">
                View all
                <ArrowRight />
              </Link>
            </Button>
          </CardHeader>
          <CardContent className="p-0">
            {queue.error ? (
              <div className="p-4">
                <DataError message={queue.error} retry={queue.reload} />
              </div>
            ) : !queue.data ? (
              <ListSkeleton />
            ) : queue.data.data.length ? (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Conversation</TableHead>
                    <TableHead>Priority</TableHead>
                    <TableHead className="hidden sm:table-cell">Opened</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {queue.data.data.map((ticket) => (
                    <TableRow key={ticket.id}>
                      <TableCell className="max-w-48">
                        <Link
                          href={`/conversations/${ticket.id}`}
                          className="block truncate text-[13px] font-medium hover:text-purple-300"
                        >
                          {ticket.subject ?? 'Untitled conversation'}
                        </Link>
                        <p className="text-muted-foreground mt-1 text-[10px]">
                          {ticket.channel.replaceAll('_', ' ').toLowerCase()}
                        </p>
                      </TableCell>
                      <TableCell>
                        <StatusPill>{ticket.priority}</StatusPill>
                      </TableCell>
                      <TableCell className="text-muted-foreground hidden text-[11px] sm:table-cell">
                        {new Date(ticket.openedAt).toLocaleDateString()}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : (
              <Empty
                title="A quiet queue."
                description="No open conversations in this workspace."
                drawing="conversation"
              />
            )}
          </CardContent>
        </Card>
        <Card className="min-w-0 border-[#28232f] bg-[#0d0b11]">
          <CardHeader className="border-border border-b py-4">
            <CardTitle>Recent investigations</CardTitle>
            <CardDescription className="mt-1.5 text-xs">
              Every run keeps its evidence.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            {activity.error ? (
              <div className="p-4">
                <DataError message={activity.error} retry={activity.reload} />
              </div>
            ) : !activity.data ? (
              <div className="space-y-4 p-5">
                {[1, 2, 3].map((i) => (
                  <Skeleton key={i} className="h-14" />
                ))}
              </div>
            ) : activity.data.data.length ? (
              <div>
                {activity.data.data.map((run) => (
                  <Link
                    key={run.id}
                    href={`/conversations/${run.conversationId}`}
                    className="border-border hover:bg-accent/30 flex items-start gap-3 border-b p-4 transition-colors last:border-0"
                  >
                    <TrazoIcon name="trace" size={24} className="shrink-0" />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-xs font-medium">
                          {run.category?.toLowerCase() ?? 'Classifying'}
                        </p>
                        <StatusPill>{run.status}</StatusPill>
                      </div>
                      <p className="text-muted-foreground mt-1.5 truncate text-[11px]">
                        {run.summary ?? 'Gathering evidence…'}
                      </p>
                      <p className="text-muted-foreground mt-2 text-[10px]">
                        {new Date(run.createdAt).toLocaleString()} ·{' '}
                        {run.mode === 'demo' ? 'Demo fixture' : 'Shadow run'}
                      </p>
                    </div>
                  </Link>
                ))}
              </div>
            ) : (
              <Empty
                title="Ready when you are."
                description="Open a conversation to start a demo or shadow investigation."
                drawing="investigate"
              />
            )}
          </CardContent>
        </Card>
      </div>
      <Card className="mt-4 border-[#28232f] bg-[#0d0b11]">
        <CardHeader className="py-4">
          <CardTitle>Queue distribution</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
            {data?.conversations.map((item) => (
              <Link
                href={`/conversations?status=${item.status}` as '/conversations'}
                key={item.status}
                className="space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground text-[11px]">
                    {item.status.replaceAll('_', ' ').toLowerCase()}
                  </span>
                  <span className="text-xs tabular-nums">{item.count}</span>
                </div>
                <div className="bg-accent h-1 overflow-hidden rounded-full">
                  <div
                    className="h-full rounded-full bg-purple-400/80"
                    style={{ width: `${tickets ? (item.count / tickets) * 100 : 0}%` }}
                  />
                </div>
              </Link>
            ))}
          </div>
          {data && !tickets && (
            <p className="text-muted-foreground text-xs">
              Your workspace is ready for its first conversation.
            </p>
          )}
        </CardContent>
      </Card>
      <p className="text-muted-foreground/60 mt-6 text-center text-[10px]">axon · Made by Somil</p>
    </div>
  )
}

function Empty({
  title,
  description,
  drawing,
}: {
  title: string
  description: string
  drawing: DrawingName
}) {
  return (
    <div className="flex flex-col items-center px-6 py-10 text-center">
      <TrazoIcon name={drawing} size={45} rotate={-5} />
      <p className="mt-4 text-sm font-medium">{title}</p>
      <p className="text-muted-foreground mt-2 max-w-xs text-xs leading-6">{description}</p>
    </div>
  )
}
