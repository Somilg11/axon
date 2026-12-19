'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import type { v1 } from '@axon/contracts'
import { Panel, StatusPill } from '@axon/ui'
import { useData, type Page } from './data'
import { EmptyView } from './empty-state'
import { Choice } from '@/components/ui/choice'
import { DataError, ListSkeleton } from './states'

export function Runs() {
  const [status, setStatus] = useState('')
  useEffect(() => {
    setStatus(new URLSearchParams(window.location.search).get('status') ?? '')
  }, [])
  const { data, error, reload } = useData<Page<v1.runs.Run>>(
    `/runs?limit=100${status ? `&status=${status}` : ''}`,
  )
  return (
    <div className="workspace-page">
      <h1 className="mb-2 text-base font-medium">Run history</h1>
      <p className="text-muted-foreground mb-6 text-xs">
        Every recommendation has a permanent trace.
      </p>
      <Choice
        workspace
        label="Run status"
        value={status}
        onChange={(value) => {
          setStatus(value)
          window.history.replaceState(null, '', `/runs${value ? `?status=${value}` : ''}`)
        }}
        options={[
          { value: '', label: 'All states' },
          ...['RUNNING', 'SHADOW_COMPLETE', 'ESCALATED', 'FAILED'].map((value) => ({
            value,
            label: value.replaceAll('_', ' '),
          })),
        ]}
        className="mb-4 w-full sm:w-56"
      />
      {error && <DataError message={error} retry={reload} />}
      <Panel title="Recent runs">
        {!data && !error && <ListSkeleton rows={5} rowHeight={88} />}
        {data && !data.data.length && (
          <EmptyView
            title="Nothing to replay yet."
            description="Run an investigation from a conversation. Its trace will appear here."
            drawing="trace"
          />
        )}
        {data?.data.map((run) => (
          <Link
            key={run.id}
            href={`/conversations/${run.conversationId}?run=${run.id}`}
            className="border-border hover:bg-accent/40 flex items-center justify-between gap-4 border-b py-4 text-xs"
          >
            <div>
              <p className="font-medium">
                {run.category ?? 'Shadow'} · {run.mode.toUpperCase()}
              </p>
              <p className="text-muted-foreground mt-1">
                {run.rootCause?.replaceAll('_', ' ') ?? run.summary ?? 'Investigation in progress'}
              </p>
              <p className="text-muted-foreground mt-2 font-mono text-[10px]">
                {run.id.slice(-10)} · {run.tokenCount} tokens · {run.costCredits.toFixed(4)} credits
              </p>
            </div>
            <StatusPill>{run.status}</StatusPill>
          </Link>
        ))}
      </Panel>
    </div>
  )
}
