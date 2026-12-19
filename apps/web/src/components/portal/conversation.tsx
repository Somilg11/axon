'use client'

import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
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

import { DataError, ListSkeleton } from './states'
import { Alert, AlertDescription } from '@/components/ui/alert'

export function Conversation({ id }: { id: string }) {
  const { request, user, workspaceId } = useSession()
  const {
    data: ticket,
    error,
    reload: reloadTicket,
  } = useData<v1.conversations.ConversationDetail>(`/conversations/${id}`)
  const {
    data: runs,
    error: historyError,
    reload,
  } = useData<Page<v1.runs.Run>>(`/runs?conversationId=${id}&limit=100`)
  const {
    data: capability,
    error: capError,
    reload: retryCapability,
  } = useData<{ configured: boolean; fixtures?: { id: string; payment: string; order: string }[] }>(
    '/agent-capabilities',
  )
  const fixture = capability?.fixtures?.find((row) => row.id === id)
  const [statuses, setStatuses] = useState<Record<string, string>>({})
  const onComplete = useCallback(
    (run: v1.runs.RunDetail) => setStatuses((old) => ({ ...old, [run.id]: run.status })),
    [],
  )
  const [selected, setSelected] = useState('')
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState('')
  const [unmasked, setUnmasked] = useState<Record<string, string>>({})
  useEffect(() => {
    setSelected('')
    setUnmasked({})
    setActionError('')
  }, [id, workspaceId])
  async function start() {
    setBusy(true)
    setActionError('')
    try {
      const run = await request<v1.runs.Run>('/runs', {
        method: 'POST',
        body: JSON.stringify({ conversationId: id, mode: 'investigation' }),
      })
      setStatuses((old) => ({ ...old, [run.id]: run.status }))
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
  const requested = useSearchParams().get('run')
  const runId = selected || runs?.data.find((row) => row.id === requested)?.id || runs?.data[0]?.id
  const running =
    runId && (statuses[runId] ?? runs?.data.find((row) => row.id === runId)?.status) === 'RUNNING'
  if (error)
    return (
      <div className="p-4 sm:p-8">
        <DataError message={error} retry={reloadTicket} />
      </div>
    )
  if (!ticket) return <ListSkeleton />
  return (
    <div className="workspace-page">
      <Link href="/conversations" className="text-muted-foreground text-xs hover:underline">
        ← Conversations
      </Link>
      <div className="my-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-base font-medium">{ticket.subject ?? 'Untitled conversation'}</h1>
          <div className="mt-2 flex gap-2">
            <StatusPill>{ticket.status}</StatusPill>
            <StatusPill>{ticket.priority}</StatusPill>
            <StatusPill>{ticket.channel}</StatusPill>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            disabled={busy || Boolean(running) || (!fixture && !capability?.configured)}
            onClick={() => void start()}
          >
            {busy
              ? 'Starting…'
              : running
                ? 'Investigating…'
                : actionError
                  ? 'Retry investigation'
                  : 'Run investigation'}
          </Button>
        </div>
      </div>
      <p className="text-muted-foreground mb-5 text-xs leading-5">
        L0 · Read only{' '}
        {fixture
          ? ' · Controlled fixture · ' +
            fixture.order +
            ' / ' +
            fixture.payment +
            ' · Policy at ticket opening (IN / store)'
          : capability && !capability.configured
            ? ' · Investigation requires a model provider. Open policy search below for extractive retrieval.'
            : ''}
      </p>
      {capError && <DataError message={capError} retry={retryCapability} />}
      {historyError && <DataError message={historyError} retry={reload} />}
      {actionError && (
        <Alert variant="destructive" className="mb-4">
          <AlertDescription role="alert">{actionError}</AlertDescription>
        </Alert>
      )}
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div className="min-w-0 space-y-4 [overflow-wrap:anywhere]">
          <Panel
            title={`Conversation · ${ticket.messageCount} ${ticket.messageCount === 1 ? 'message' : 'messages'}`}
          >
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
          <KnowledgeRunForm
            key={`${workspaceId}:${id}`}
            conversationId={id}
            onStarted={(runId) => {
              setSelected(runId)
              reload()
            }}
          />
        </div>
        <div className="min-w-0 space-y-3">
          {runs?.data.length ? (
            <Choice
              workspace
              label="Run history"
              value={runId ?? ''}
              onChange={setSelected}
              options={[
                ...(selected && !runs.data.some((r) => r.id === selected)
                  ? [{ value: selected, label: 'New run · starting' }]
                  : []),
                ...runs.data.map((run) => ({
                  value: run.id,
                  label: `${run.mode.toUpperCase()} · ${new Date(run.createdAt).toLocaleString()} · ${(statuses[run.id] ?? run.status).replaceAll('_', ' ')}`,
                })),
              ]}
              className="mb-3 w-full min-w-0"
            />
          ) : null}
          {runId ? (
            <Trace key={`${workspaceId}.${runId}`} runId={runId} onComplete={onComplete} />
          ) : (
            <Panel title="Operator handoff">
              <EmptyState>
                Run an investigation to check the evidence. No customer data will change.
              </EmptyState>
            </Panel>
          )}
        </div>
      </div>
    </div>
  )
}
