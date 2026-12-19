'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import type { v1 } from '@axon/contracts'
import { StatusPill } from '@axon/ui'
import { useData, type Page } from './data'
import { useSession } from './session'
import { EmptyView } from './empty-state'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Choice } from '@/components/ui/choice'
import { Checkbox } from '@/components/ui/checkbox'
import { PromptDialog } from '@/components/ui/prompt-dialog'
import { DataError, ListSkeleton } from './states'

const ROW_HEIGHT = 68
const FILTERS = [
  {
    key: 'status',
    label: 'State',
    values: ['OPEN', 'PENDING', 'AWAITING_CUSTOMER', 'RESOLVED', 'CLOSED'],
  },
  { key: 'priority', label: 'Priority', values: ['LOW', 'NORMAL', 'HIGH', 'URGENT'] },
  {
    key: 'category',
    label: 'Category',
    values: ['PAYMENT', 'REFUND', 'SHIPPING', 'ACCOUNT', 'SUBSCRIPTION', 'OTHER'],
  },
  {
    key: 'rootCause',
    label: 'Root cause',
    values: [
      'PAYMENT_WEBHOOK_FAILURE',
      'PAYMENT_DECLINED',
      'REFUND_PENDING',
      'SHIPMENT_DELAY',
      'UNKNOWN',
    ],
  },
  { key: 'confidence', label: 'Confidence', values: ['low', 'medium', 'high'] },
] as const

export function Tickets() {
  const { data: capability } = useData<{
    fixtures?: { id: string; order: string; payment: string }[]
  }>('/agent-capabilities')
  const { workspaceId, user } = useSession()
  const [query, setQuery] = useState('')
  const [ready, setReady] = useState(false)
  const [saved, setSaved] = useState<Array<{ name: string; query: string }>>([])
  const [cursor, setCursor] = useState<string | null>(null)
  const [earlier, setEarlier] = useState<v1.runs.Ticket[]>([])
  const [scroll, setScroll] = useState(0)
  const { data, error, reload } = useData<Page<v1.runs.Ticket>>(
    `/tickets?limit=100&${query}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`,
  )
  const storage = `axon.views.${user.userId}.${workspaceId}`
  useEffect(() => {
    setQuery(window.location.search.slice(1))
    setReady(true)
    try {
      setSaved(
        JSON.parse(localStorage.getItem(storage) ?? '[]') as Array<{ name: string; query: string }>,
      )
    } catch {
      setSaved([])
    }
    setCursor(null)
    setEarlier([])
  }, [storage])
  function change(key: string, value: string) {
    const params = new URLSearchParams(query)
    if (value) params.set(key, value)
    else params.delete(key)
    apply(params.toString())
  }
  function apply(next: string) {
    setQuery(next)
    setCursor(null)
    setEarlier([])
    setScroll(0)
    window.history.replaceState(null, '', `/conversations${next ? `?${next}` : ''}`)
  }
  function save(name: string) {
    const views = [...saved.filter((v) => v.name !== name), { name, query }].slice(-20)
    setSaved(views)
    localStorage.setItem(storage, JSON.stringify(views))
  }
  const rows = [...earlier, ...(data?.data ?? [])]
  const start = Math.max(0, Math.floor(scroll / ROW_HEIGHT) - 5)
  const visible = rows.slice(start, start + 30)
  const params = new URLSearchParams(query)
  return (
    <div className="workspace-page">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-base font-medium">Conversations</h1>
          <p className="text-muted-foreground mt-1 text-xs">
            Customer issues and the evidence behind them.
          </p>
        </div>
        <PromptDialog
          trigger={<Button variant="outline">Save view</Button>}
          title="Save this view"
          description="Save these filters for this workspace. You can share the page URL with your team."
          label="View name"
          submitLabel="Save view"
          onSubmit={save}
        />
      </div>
      {Boolean(capability?.fixtures?.length) && (
        <section aria-label="Local demo" className="mb-6 grid gap-3 sm:grid-cols-2">
          {capability?.fixtures?.map((item) => (
            <Link
              key={item.id}
              href={`/conversations/${item.id}`}
              className="border-border bg-card hover:border-primary focus-visible:ring-primary rounded-xl border p-4 focus-visible:ring-2"
            >
              <span className="text-muted-foreground text-xs">
                Local demo · {item.order} / {item.payment}
              </span>
              <strong className="mt-2 block text-sm">
                {item.payment === 'PAY-7004'
                  ? 'Failed retry · missing delivery'
                  : 'Captured payment · failed webhook'}{' '}
                →
              </strong>
            </Link>
          ))}
        </section>
      )}
      <div className="mb-4 flex flex-wrap gap-2">
        <Input
          aria-label="Search subjects"
          value={params.get('search') ?? ''}
          onChange={(e) => change('search', e.target.value)}
          placeholder="Search subjects…"
          className="w-full sm:w-56"
        />
        {FILTERS.map((filter) => (
          <Choice
            workspace
            key={filter.key}
            label={filter.label}
            value={params.get(filter.key) ?? ''}
            onChange={(value) => change(filter.key, value)}
            options={[
              { value: '', label: `${filter.label}: all` },
              ...filter.values.map((value) => ({ value, label: value.replaceAll('_', ' ') })),
            ]}
            className="w-full sm:w-auto sm:max-w-56"
          />
        ))}
        <Input
          aria-label="Agent prompt version"
          placeholder="Prompt version"
          className="w-full sm:w-40"
          value={params.get('promptVersion') ?? ''}
          onChange={(e) => change('promptVersion', e.target.value)}
        />
        <div className="flex min-h-10 items-center gap-2">
          <Checkbox
            id="sla-risk"
            checked={params.get('slaRisk') === 'true'}
            onCheckedChange={(checked) => change('slaRisk', checked === true ? 'true' : '')}
          />
          <Label htmlFor="sla-risk" className="text-xs">
            SLA risk
          </Label>
        </div>
      </div>
      {saved.length > 0 && (
        <div className="mb-4 flex flex-wrap gap-2">
          {saved.map((view) => (
            <Button key={view.name} variant="secondary" size="sm" onClick={() => apply(view.query)}>
              {view.name}
            </Button>
          ))}
        </div>
      )}
      {error && <DataError message={error} retry={reload} />}
      <div className="border-border bg-card overflow-hidden rounded-lg border">
        <div className="border-border text-muted-foreground flex justify-between border-b px-5 py-3 text-[11px]">
          <span>SUBJECT / CUSTOMER ISSUE</span>
          <span>PRIORITY · STATE · DIAGNOSIS</span>
        </div>
        {!data && !error && rows.length === 0 && (
          <div className="h-[60dvh] overflow-hidden">
            <ListSkeleton rows={10} />
          </div>
        )}
        {ready && data && rows.length === 0 && (
          <EmptyView
            title={query ? 'No matches this time.' : 'Your queue is clear.'}
            description={
              query
                ? 'Try a different search or clear the filters to see all conversations.'
                : 'New customer conversations will appear here when they arrive.'
            }
            action={query ? 'Clear filters' : undefined}
            onAction={query ? () => apply('') : undefined}
          />
        )}
        <div
          hidden={rows.length === 0}
          onScroll={(e) => setScroll(e.currentTarget.scrollTop)}
          className="h-[60dvh] overflow-auto"
          role="list"
          aria-label="Conversations"
        >
          <div style={{ height: rows.length * ROW_HEIGHT, position: 'relative' }}>
            {visible.map((ticket, offset) => (
              <Link
                role="listitem"
                key={ticket.id}
                href={`/conversations/${ticket.id}`}
                className="border-border hover:bg-accent/40 absolute left-0 flex w-full items-center justify-between gap-4 border-b px-5"
                style={{ top: (start + offset) * ROW_HEIGHT, height: ROW_HEIGHT }}
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-medium">
                    {ticket.subject ?? 'Untitled conversation'}
                  </p>
                  <p className="text-muted-foreground mt-1 font-mono text-[10px]">
                    {ticket.id.slice(-10)} · {ticket.channel.replaceAll('_', ' ')} ·{' '}
                    {new Date(ticket.openedAt).toLocaleDateString()}
                  </p>
                </div>
                <div className="flex max-w-[42%] shrink-0 flex-wrap items-center justify-end gap-1 sm:gap-2">
                  <span className="text-muted-foreground hidden text-[11px] lg:block">
                    {ticket.runs[0]?.rootCause?.replaceAll('_', ' ') ??
                      ticket.runs[0]?.category ??
                      'Not investigated'}
                  </span>
                  <StatusPill>{ticket.priority}</StatusPill>
                  <StatusPill>{ticket.status}</StatusPill>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </div>
      {data?.pageInfo.hasMore && (
        <Button
          variant="outline"
          className="mt-4"
          onClick={() => {
            setEarlier(rows)
            setCursor(data.pageInfo.nextCursor)
          }}
        >
          Load more
        </Button>
      )}
      <p className="text-muted-foreground mt-3 text-[11px]">
        {rows.length} loaded · Filters are shareable in this page&apos;s URL.
      </p>
    </div>
  )
}
