'use client'

import { useState } from 'react'
import { ArrowUpRight, Check, Clock3, Search, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Choice } from '@/components/ui/choice'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { ScrollArea } from '@/components/ui/scroll-area'
import { TrazoIcon } from '@/components/marketing/trazo-icon'
import { EmptyView } from './empty-state'

interface Approval {
  id: string
  title: string
  category: string
  reference: string
  amount: string
  summary: string
  reason: string
  impact: string
  action: string
  urgent: boolean
  evidence: Array<{ label: string; value: string }>
  policies: Array<{ label: string; rule: string }>
}

/** Clearly labelled examples drive the Phase 4 inbox. Phase 8 owns live decisions and authorization. */
const EXAMPLES: Approval[] = [
  {
    id: 'example-refund',
    title: 'Refund above the automatic limit',
    category: 'Refund',
    reference: 'ORD-1042',
    amount: '₹8,000.00',
    urgent: true,
    summary:
      'The customer returned the order and requested a refund. The payment was captured, but the amount and order age require a human review.',
    reason: 'Two policy checks need your attention.',
    impact: 'One payment. ₹8,000.00 would be returned to the original payment method.',
    action: 'Approve refund',
    evidence: [
      { label: 'Payment', value: 'Captured · ₹8,000.00' },
      { label: 'Order', value: 'Returned · placed 45 days ago' },
      { label: 'Customer request', value: 'Refund to the original payment method' },
    ],
    policies: [
      { label: 'Amount exceeds the ₹5,000 automatic limit', rule: 'refund.auto_cap_exceeded' },
      { label: 'Order is outside the 30-day refund window', rule: 'refund.window_expired' },
    ],
  },
  {
    id: 'example-delivery',
    title: 'Replacement for a missing delivery',
    category: 'Delivery',
    reference: 'ORD-1088',
    amount: '₹2,450.00',
    urgent: false,
    summary:
      'Tracking shows a completed delivery. The customer reports that the parcel never arrived. Review the carrier evidence before authorizing a replacement.',
    reason: 'The carrier record and customer report disagree.',
    impact: 'One replacement order. The original order would remain visible in the audit history.',
    action: 'Approve replacement',
    evidence: [
      { label: 'Carrier status', value: 'Marked delivered' },
      { label: 'Customer report', value: 'Parcel not received' },
      { label: 'Delivery evidence', value: 'Requires carrier confirmation' },
    ],
    policies: [
      {
        label: 'Delivery discrepancy requires human confirmation',
        rule: 'delivery.discrepancy_review',
      },
    ],
  },
  {
    id: 'example-plan',
    title: 'Review a subscription adjustment',
    category: 'Subscription',
    reference: 'SUB-0216',
    amount: '₹499.00',
    urgent: false,
    summary:
      'The customer requested a cancellation after a renewal. Review the service period and cancellation request before making a billing adjustment.',
    reason: 'A billing adjustment needs explicit approval.',
    impact: 'One subscription period. A ₹499.00 adjustment is proposed.',
    action: 'Approve adjustment',
    evidence: [
      { label: 'Subscription', value: 'Active · monthly plan' },
      { label: 'Renewal', value: 'Current service period' },
      { label: 'Request', value: 'Cancel and review the renewal charge' },
    ],
    policies: [
      {
        label: 'Billing adjustments require a human decision',
        rule: 'subscription.adjustment_review',
      },
    ],
  },
]

export function Approvals() {
  const [query, setQuery] = useState('')
  const [view, setView] = useState('pending')
  const [category, setCategory] = useState('')
  const [selected, setSelected] = useState(EXAMPLES[0]!.id)
  const [mobileOpen, setMobileOpen] = useState(false)
  const filtered =
    view === 'completed'
      ? []
      : EXAMPLES.filter(
          (item) =>
            (!category || item.category === category) &&
            `${item.title} ${item.reference}`.toLowerCase().includes(query.toLowerCase()),
        )
  const active = filtered.find((item) => item.id === selected) ?? filtered[0]
  return (
    <div className="flex h-[calc(100dvh-64px)] min-h-0 flex-col overflow-hidden">
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 px-4 py-6 sm:px-6 xl:px-8">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Approvals</h1>
          <p className="text-muted-foreground mt-1.5 text-xs">
            A decision queue for the things that need a person.
          </p>
        </div>
        <Badge className="border-purple-400/20 bg-purple-400/10 text-purple-300">
          Preview inbox
        </Badge>
      </header>
      <div className="border-border bg-card/40 shrink-0 border-y px-4 py-3 sm:px-6 xl:px-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Tabs value={view} onValueChange={setView}>
            <TabsList className="bg-transparent p-0">
              <TabsTrigger
                value="pending"
                className="gap-2 data-[state=active]:bg-purple-400/10 data-[state=active]:text-purple-200"
              >
                Needs review
                <Badge variant="outline" className="px-1.5 text-[10px]">
                  3
                </Badge>
              </TabsTrigger>
              <TabsTrigger value="completed">Completed</TabsTrigger>
            </TabsList>
          </Tabs>
          <p className="text-muted-foreground text-[11px]">
            Sample requests · decisions are disabled
          </p>
        </div>
      </div>
      <div className="grid min-h-0 flex-1 overflow-hidden md:grid-cols-[310px_minmax(0,1fr)] xl:grid-cols-[350px_minmax(0,1fr)]">
        <section
          className="border-border flex min-h-0 min-w-0 flex-col overflow-hidden md:border-r"
          aria-label="Approval requests"
        >
          <div className="border-border shrink-0 space-y-3 border-b p-4">
            <div className="relative">
              <Search className="text-muted-foreground absolute left-3 top-2.5 size-3.5" />
              <Input
                aria-label="Search approval requests"
                placeholder="Search requests…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="h-9 pl-9"
              />
            </div>
            <Choice
              workspace
              label="Request category"
              value={category}
              onChange={setCategory}
              options={[
                { value: '', label: 'All request types' },
                ...['Refund', 'Delivery', 'Subscription'].map((value) => ({ value, label: value })),
              ]}
              className="h-8 w-full border-0 bg-transparent px-1 text-xs"
            />
          </div>
          <ScrollArea className="min-h-0 flex-1">
            {filtered.length ? (
              <div className="space-y-1 p-2">
                {filtered.map((item) => (
                  <Button
                    key={item.id}
                    variant="ghost"
                    onClick={() => {
                      setSelected(item.id)
                      if (window.matchMedia('(max-width: 767px)').matches) setMobileOpen(true)
                    }}
                    aria-pressed={active?.id === item.id}
                    className={cn(
                      'h-auto w-full flex-col items-stretch gap-0 whitespace-normal rounded-lg border border-transparent px-3 py-4 text-left',
                      active?.id === item.id &&
                        'border-purple-400/20 bg-purple-400/[0.07] hover:bg-purple-400/10',
                    )}
                  >
                    <span className="mb-3 flex items-center justify-between gap-2">
                      <span className="text-muted-foreground text-[10px] font-normal">
                        {item.reference} · {item.category}
                      </span>
                      {item.urgent && (
                        <span className="flex items-center gap-1 text-[10px] font-normal text-amber-300/80">
                          <Clock3 size={10} />
                          Priority
                        </span>
                      )}
                    </span>
                    <span className="flex items-start gap-2">
                      <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-purple-400" />
                      <span className="text-[13px] font-medium leading-5">{item.title}</span>
                    </span>
                    <span className="text-muted-foreground ml-3.5 mt-2 line-clamp-2 text-[11px] font-normal leading-5">
                      {item.reason}
                    </span>
                    <span className="ml-3.5 mt-3 flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-medium text-purple-200">
                        {item.amount}
                      </span>
                      <span className="text-muted-foreground text-[10px] font-normal">
                        Awaiting review
                      </span>
                    </span>
                  </Button>
                ))}
              </div>
            ) : (
              <EmptyView
                title={view === 'completed' ? 'All clear.' : 'No requests found.'}
                description={
                  view === 'completed'
                    ? 'Completed decisions will appear here when live approvals are enabled.'
                    : 'Try a different search or request type.'
                }
                drawing="check"
              />
            )}
          </ScrollArea>
        </section>
        <section
          className="hidden min-h-0 min-w-0 flex-col overflow-hidden md:flex"
          aria-label="Selected approval"
        >
          {active ? (
            <RequestDetail key={active.id} approval={active} />
          ) : (
            <EmptyView
              title="Nothing selected."
              description="Choose a request from the inbox to review its context."
              drawing="investigate"
            />
          )}
        </section>
      </div>
      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent className="w-full overflow-hidden p-0 sm:max-w-lg">
          <SheetHeader className="shrink-0 px-5 pt-6">
            <SheetTitle>Review request</SheetTitle>
            <SheetDescription>Sample request. No live action can be executed.</SheetDescription>
          </SheetHeader>
          {active && <RequestDetail key={active.id} approval={active} />}
        </SheetContent>
      </Sheet>
    </div>
  )
}

function RequestDetail({ approval }: { approval: Approval }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <header className="border-border shrink-0 border-b px-5 py-6 lg:px-8">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <span className="text-muted-foreground font-mono text-[11px]">{approval.reference}</span>
          <Badge variant="warning" className="gap-1.5">
            <span className="size-1 rounded-full bg-current" />
            Needs your review
          </Badge>
        </div>
        <h2 className="max-w-lg text-xl font-semibold leading-snug tracking-tight">
          {approval.title}
        </h2>
        <div className="mt-4 flex items-center gap-3">
          <TrazoIcon name="human" size={24} />
          <p className="text-muted-foreground text-xs">Recommended by axon · shadow mode</p>
        </div>
      </header>
      <Tabs defaultValue="summary" className="min-h-0 flex-1 gap-0 overflow-hidden">
        <div className="border-border shrink-0 border-b px-5 lg:px-8">
          <TabsList className="h-12 bg-transparent p-0">
            <TabsTrigger value="summary" className="h-9 px-4">
              Summary
            </TabsTrigger>
            <TabsTrigger value="evidence" className="h-9 px-4">
              Evidence
              <Badge variant="outline" className="ml-1 px-1.5 text-[9px]">
                {approval.evidence.length}
              </Badge>
            </TabsTrigger>
            <TabsTrigger value="trace" className="h-9 px-4">
              Trace
            </TabsTrigger>
          </TabsList>
        </div>
        <ScrollArea className="min-h-0 flex-1">
          <TabsContent value="summary" className="m-0 space-y-7 px-5 py-6 lg:px-8">
            <p className="text-muted-foreground max-w-xl text-[13px] leading-7">
              {approval.summary}
            </p>
            <div className="grid gap-5 rounded-xl border border-purple-400/15 bg-purple-400/[0.025] p-5 sm:grid-cols-2">
              <div>
                <p className="text-muted-foreground text-[11px]">Proposed amount</p>
                <p className="mt-2 text-2xl font-medium tracking-tight text-purple-200">
                  {approval.amount}
                </p>
              </div>
              <div>
                <p className="text-muted-foreground text-[11px]">Scope of this decision</p>
                <p className="mt-2 text-xs leading-6">{approval.impact}</p>
              </div>
            </div>
            <div>
              <h3 className="mb-4 text-xs font-medium">Why this needs approval</h3>
              <div className="space-y-3">
                {approval.policies.map((policy) => (
                  <div key={policy.rule} className="flex gap-3">
                    <span className="mt-1 size-1.5 shrink-0 rounded-full bg-amber-300/70" />
                    <div>
                      <p className="text-xs leading-5">{policy.label}</p>
                      <p className="text-muted-foreground mt-1 font-mono text-[10px]">
                        {policy.rule}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </TabsContent>
          <TabsContent value="evidence" className="m-0 px-5 py-6 lg:px-8">
            <h3 className="mb-5 text-sm font-medium">The records behind this request</h3>
            <dl className="divide-border divide-y">
              {approval.evidence.map((item) => (
                <div
                  key={item.label}
                  className="grid gap-2 py-4 sm:grid-cols-[130px_minmax(0,1fr)]"
                >
                  <dt className="text-muted-foreground text-xs">{item.label}</dt>
                  <dd className="text-xs leading-6">{item.value}</dd>
                </div>
              ))}
            </dl>
            <p className="text-muted-foreground mt-6 text-[11px]">
              Illustrative records for this preview request.
            </p>
          </TabsContent>
          <TabsContent value="trace" className="m-0 px-5 py-6 lg:px-8">
            <ol className="space-y-0">
              {[
                'Issue classified',
                'System records gathered',
                'Approval requirement identified',
                'Handed to a human for review',
              ].map((step, i) => (
                <li key={step} className="relative flex gap-4 pb-7 last:pb-0">
                  <span className="relative z-10 flex size-6 shrink-0 items-center justify-center rounded-full border border-purple-400/25 bg-[#171020] font-mono text-[9px] text-purple-300">
                    {i + 1}
                  </span>
                  {i < 3 && (
                    <span className="absolute left-3 top-6 h-full border-l border-purple-400/15" />
                  )}
                  <p className="pt-1 text-xs">{step}</p>
                </li>
              ))}
            </ol>
            <p className="text-muted-foreground mt-7 text-[11px]">
              Sample trace. Live runs have independent, replayable evidence.
            </p>
          </TabsContent>
        </ScrollArea>
      </Tabs>
      <footer className="border-border bg-card/30 mt-auto flex shrink-0 flex-wrap items-center justify-between gap-4 border-t px-5 py-4 lg:px-8">
        <p className="text-muted-foreground max-w-56 text-[10px] leading-5">
          Preview only. Decisions become available when live approval rules are enabled.
        </p>
        <div className="flex gap-2">
          <Button variant="outline" disabled className="h-9 gap-2 text-xs">
            <X size={13} />
            Decline
          </Button>
          <Button disabled className="h-9 gap-2 bg-purple-500 text-xs">
            <Check size={13} />
            {approval.action}
            <ArrowUpRight size={12} />
          </Button>
        </div>
      </footer>
    </div>
  )
}
