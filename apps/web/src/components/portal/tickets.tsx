'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import type { v1 } from '@axon/contracts'
import { StatusPill } from '@axon/ui'
import { useData } from './data'
import { ListPagination, useListPage } from './list-pagination'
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
  const pagination = useListPage<v1.runs.Ticket>('/tickets', query, ready)
  const { data, error, reload } = pagination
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
  }, [storage])
  function change(key: string, value: string) {
    const params = new URLSearchParams(query)
    if (value) params.set(key, value)
    else params.delete(key)
    apply(params.toString())
  }
  function apply(next: string) {
    setQuery(next)
    pagination.reset()
    window.history.replaceState(null, '', `/conversations${next ? `?${next}` : ''}`)
  }
  function save(name: string) {
    const views = [...saved.filter((v) => v.name !== name), { name, query }].slice(-20)
    setSaved(views)
    localStorage.setItem(storage, JSON.stringify(views))
  }
  const rows = data?.data ?? []
  const params = new URLSearchParams(query)
  return (
    <div className="workspace-page">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1>Conversations</h1>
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
        <section aria-label="Local demo" className="mb-4 grid gap-3 sm:grid-cols-2">
          {capability?.fixtures?.map((item) => (
            <Link
              key={item.id}
              href={`/conversations/${item.id}`}
              className="border-border bg-card hover:border-input rounded-lg border p-3 transition-colors focus-visible:ring-2"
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
      <div className="mb-4 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        <Input
          aria-label="Search subjects"
          value={params.get('search') ?? ''}
          onChange={(e) => change('search', e.target.value)}
          placeholder="Search subjects…"
          className="col-span-2 w-full sm:w-56"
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
            className="w-full min-w-0 sm:w-auto sm:max-w-56"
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
      <div>
        <div
          aria-hidden="true"
          className="workspace-list-scroll border-border text-muted-foreground hidden overflow-hidden border-b px-2 pb-2 text-[13px] md:grid md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)_90px_110px_100px] md:gap-4"
        >
          <span>Subject</span>
          <span>Diagnosis</span>
          <span>Priority</span>
          <span>State</span>
          <span>Opened</span>
        </div>
        <div
          key={JSON.stringify([pagination.scope, pagination.page])}
          className="workspace-list-scroll h-[60dvh] overflow-auto"
          aria-busy={pagination.pending}
        >
          {!data && !error && <ListSkeleton rows={10} />}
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
          <ul aria-label="Conversations">
            {rows.map((ticket) => (
              <li key={ticket.id}>
                <Link
                  href={`/conversations/${ticket.id}`}
                  className="border-border hover:bg-secondary/60 grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 border-b px-2 py-2 transition-colors md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)_90px_110px_100px]"
                  style={{ minHeight: ROW_HEIGHT }}
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium">
                      {ticket.subject ?? 'Untitled conversation'}
                    </p>
                    <p className="text-muted-foreground truncate text-[13px]">
                      {sentence(ticket.channel)} · {ticket.id.slice(-10)}
                    </p>
                  </div>
                  <span className="text-muted-foreground truncate text-[13px] max-md:hidden">
                    {sentence(
                      ticket.runs[0]?.rootCause ?? ticket.runs[0]?.category ?? 'Not investigated',
                    )}
                  </span>
                  <span className="max-md:hidden">
                    <StatusPill>{ticket.priority}</StatusPill>
                  </span>
                  <StatusPill>{ticket.status}</StatusPill>
                  <span className="text-muted-foreground text-[13px] tabular-nums max-md:hidden">
                    {new Date(ticket.openedAt).toLocaleDateString()}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
        <ListPagination {...pagination} />
      </div>
      <p className="text-muted-foreground mt-3 text-[11px]">
        Filters are shareable in this page&apos;s URL.
      </p>
    </div>
  )
}

/** Stored enums read as words, not constants. */
function sentence(value: string) {
  const words = value.replaceAll('_', ' ').toLowerCase()
  return words.charAt(0).toUpperCase() + words.slice(1)
}
