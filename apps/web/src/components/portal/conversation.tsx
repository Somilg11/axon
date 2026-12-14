'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Panel, StatusPill, EmptyState } from '@axon/ui'
import type { v1 } from '@axon/contracts'
import { useData, type Page } from './data'
import { useSession } from './session'
import { Trace } from './trace'
import { KnowledgeRunForm } from './knowledge-run-form'
import { Button } from '@/components/ui/button'
import { Choice } from '@/components/ui/choice'
import { PromptDialog } from '@/components/ui/prompt-dialog'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { DataError, ListSkeleton } from './states'
import { Alert, AlertDescription } from '@/components/ui/alert'

export function Conversation({ id }: { id: string }) {
  const { request, user, workspaceId } = useSession()
  const {
    data: ticket,
    error,
    reload: reloadTicket,
  } = useData<v1.conversations.ConversationDetail>(`/conversations/${id}`)
  const { data: runs, reload } = useData<Page<v1.runs.Run>>(`/runs?conversationId=${id}&limit=50`)
  const { data: capability } = useData<{ configured: boolean }>('/agent-capabilities')
  const [selected, setSelected] = useState('')
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState('')
  const [unmasked, setUnmasked] = useState<Record<string, string>>({})
  useEffect(() => {
    setSelected('')
    setUnmasked({})
    setActionError('')
  }, [id, workspaceId])
  async function start(mode: 'demo' | 'triage' | 'investigation') {
    setBusy(true)
    setActionError('')
    try {
      const run = await request<v1.runs.Run>('/runs', {
        method: 'POST',
        body: JSON.stringify({ conversationId: id, mode }),
      })
      setSelected(run.id)
      reload()
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Run failed to start.')
    } finally {
      setBusy(false)
    }
  }
  async function unmask(messageId: string, reason: string) {
    const result = await request<{ body: string }>(`/conversations/${id}/unmask`, {
      method: 'POST',
      body: JSON.stringify({ messageId, reason }),
    })
    setUnmasked((current) => ({ ...current, [messageId]: result.body }))
  }
  const runId = selected || runs?.data[0]?.id
  if (error)
    return (
      <div className="p-4 sm:p-8">
        <DataError message={error} retry={reloadTicket} />
      </div>
    )
  if (!ticket) return <ListSkeleton />
  return (
    <div className="p-5 lg:p-6">
      <Link href="/conversations" className="text-muted-foreground text-xs hover:underline">
        ← Conversations
      </Link>
      <div className="my-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold">{ticket.subject ?? 'Untitled conversation'}</h1>
          <div className="mt-2 flex gap-2">
            <StatusPill>{ticket.status}</StatusPill>
            <StatusPill>{ticket.priority}</StatusPill>
            <StatusPill>{ticket.channel}</StatusPill>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => {
              void start('demo')
            }}
          >
            Demo trace
          </Button>
          <Button
            variant="outline"
            disabled={busy || !capability?.configured}
            onClick={() => {
              void start('triage')
            }}
          >
            Triage
          </Button>
          <Button
            disabled={busy || !capability?.configured}
            onClick={() => {
              void start('investigation')
            }}
          >
            {busy ? 'Starting…' : 'Investigate'}
          </Button>
        </div>
      </div>
      {capability && !capability.configured && (
        <p className="text-muted-foreground mb-4 text-xs">
          Live agents need an LLM provider key. Demo traces are available now.
        </p>
      )}
      {actionError && (
        <Alert variant="destructive" className="mb-4">
          <AlertDescription role="alert">{actionError}</AlertDescription>
        </Alert>
      )}
      <KnowledgeRunForm
        key={`${workspaceId}:${id}`}
        conversationId={id}
        onStarted={(runId) => {
          setSelected(runId)
          reload()
        }}
      />
      <Tabs defaultValue="conversation" className="w-full">
        <TabsList className="mb-4 grid w-full grid-cols-3 xl:hidden">
          <TabsTrigger value="conversation">Conversation</TabsTrigger>
          <TabsTrigger value="trace">Evidence & trace</TabsTrigger>
          <TabsTrigger value="context">Context</TabsTrigger>
        </TabsList>
        <div className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(240px,1fr)_minmax(320px,1.4fr)_200px]">
          <TabsContent
            value="conversation"
            className="mt-0 min-w-0 data-[state=inactive]:hidden xl:data-[state=inactive]:block"
            forceMount
          >
            <Panel title={`Conversation · ${ticket.messageCount} messages`}>
              <div className="space-y-4">
                {ticket.messages.map((message) => (
                  <article
                    key={message.id}
                    className={`border-border rounded-lg border p-3 ${message.direction === 'INBOUND' ? 'bg-background' : 'bg-accent/40'}`}
                  >
                    <div className="text-muted-foreground mb-2 flex justify-between text-[10px]">
                      <span>{message.authorType.replaceAll('_', ' ')}</span>
                      <time>{new Date(message.sentAt).toLocaleTimeString()}</time>
                    </div>
                    <p className="whitespace-pre-wrap text-[13px] leading-6">
                      {unmasked[message.id] ?? message.body}
                    </p>
                    {message.redacted && (
                      <div className="text-muted-foreground mt-2 flex items-center gap-2 text-[10px]">
                        <span>
                          {unmasked[message.id] ? 'Original visible · audited' : 'PII redacted'}
                        </span>
                        {user.memberships.some((m) => m.piiAccess) &&
                          (unmasked[message.id] ? (
                            <Button
                              variant="link"
                              size="sm"
                              onClick={() =>
                                setUnmasked((current) => {
                                  const next = { ...current }
                                  delete next[message.id]
                                  return next
                                })
                              }
                            >
                              Hide
                            </Button>
                          ) : (
                            <PromptDialog
                              trigger={
                                <Button variant="link" size="sm">
                                  View original
                                </Button>
                              }
                              title="View original message"
                              description="This access is recorded in the audit log. Explain why you need the original customer data."
                              label="Reason for access"
                              submitLabel="View original"
                              minLength={10}
                              multiline
                              onSubmit={(reason) => unmask(message.id, reason)}
                            />
                          ))}
                      </div>
                    )}
                  </article>
                ))}
                {!ticket.messages.length && <EmptyState>No messages yet.</EmptyState>}
              </div>
            </Panel>
          </TabsContent>
          <TabsContent
            value="trace"
            className="mt-0 min-w-0 data-[state=inactive]:hidden xl:data-[state=inactive]:block"
            forceMount
          >
            <div>
              {runs?.data.length ? (
                <Choice
                  label="Replay run"
                  value={runId ?? ''}
                  onChange={setSelected}
                  options={[
                    ...(selected && !runs.data.some((r) => r.id === selected)
                      ? [{ value: selected, label: 'New run · starting' }]
                      : []),
                    ...runs.data.map((run) => ({
                      value: run.id,
                      label: `${run.mode.toUpperCase()} · ${new Date(run.createdAt).toLocaleString()} · ${run.status.replaceAll('_', ' ')}`,
                    })),
                  ]}
                  className="mb-3 w-full min-w-0"
                />
              ) : null}
              {runId ? (
                <Trace key={`${workspaceId}.${runId}`} runId={runId} />
              ) : (
                <Panel title="Evidence & trace">
                  <EmptyState>Start a demo or investigation to see the reasoning.</EmptyState>
                </Panel>
              )}
            </div>
          </TabsContent>
          <TabsContent
            value="context"
            className="mt-0 min-w-0 data-[state=inactive]:hidden xl:data-[state=inactive]:block"
            forceMount
          >
            <Panel title="Context">
              <dl className="space-y-4 text-xs">
                {[
                  ['Customer', ticket.customerId ?? 'Not linked'],
                  ['Queue', ticket.queueId ?? 'Unrouted'],
                  ['Assigned to', ticket.assigneeId ?? 'Unassigned'],
                  [
                    'SLA due',
                    ticket.slaDueAt ? new Date(ticket.slaDueAt).toLocaleString() : 'No SLA set',
                  ],
                  ['Opened', new Date(ticket.openedAt).toLocaleString()],
                ].map(([label, value]) => (
                  <div key={label}>
                    <dt className="text-muted-foreground mb-1">{label}</dt>
                    <dd className="break-all">{value}</dd>
                  </div>
                ))}
              </dl>
              <p className="border-border text-muted-foreground mt-5 border-t pt-4 text-[11px] leading-5">
                L0 shadow mode. Agents cannot change orders, payments, or ticket state.
              </p>
            </Panel>
          </TabsContent>
        </div>
      </Tabs>
    </div>
  )
}
