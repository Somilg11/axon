'use client'

import { useEffect, useState } from 'react'
import { Handoff } from './handoff-card'
import { Activity } from 'lucide-react'
import { Panel, StatusPill } from '@axon/ui'
import type { v1 } from '@axon/contracts'
import { useSession } from './session'
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { ListSkeleton } from './states'

export function Trace({
  runId,
  onComplete,
}: {
  runId: string
  onComplete?: (run: v1.runs.RunDetail) => void
}) {
  const { request, workspaceId } = useSession()
  const [revision, retry] = useState(0)
  const [detail, setDetail] = useState<v1.runs.RunDetail | null>(null)
  const [error, setError] = useState('')
  const [connected, setConnected] = useState(false)
  useEffect(() => {
    let active = true
    let events: EventSource | undefined
    setDetail(null)
    setError('')
    async function load() {
      try {
        const initial = await request<v1.runs.RunDetail>(`/runs/${runId}`)
        if (!active) return
        setDetail(initial)
        if (initial.status !== 'RUNNING') onComplete?.(initial)
        const completed = initial.steps.filter((s) => s.status !== 'STARTED')
        const after = completed.at(-1)?.sequence ?? 0
        if (initial.status !== 'RUNNING') return
        events = new EventSource(
          `/api/axon/runs/${runId}/events?workspace=${encodeURIComponent(workspaceId)}&after=${after}`,
        )
        events.onopen = () => {
          if (active) {
            setConnected(true)
            setError('')
          }
        }
        events.onerror = () => {
          if (active) {
            setConnected(false)
            setError('Reconnecting to trace. Persisted steps will backfill.')
          }
        }
        events.addEventListener('step', (event: MessageEvent<string>) => {
          const step = JSON.parse(event.data) as v1.runs.RunStep
          if (active)
            setDetail((current) =>
              current
                ? {
                    ...current,
                    steps: [
                      ...current.steps.filter((s) => s.sequence !== step.sequence),
                      step,
                    ].sort((a, b) => a.sequence - b.sequence),
                  }
                : current,
            )
        })
        events.addEventListener('done', () => {
          events?.close()
          setConnected(false)
          void request<v1.runs.RunDetail>(`/runs/${runId}`)
            .then((result) => {
              if (active) {
                setDetail(result)
                onComplete?.(result)
                setError('')
              }
            })
            .catch(() => {
              if (active) setError('Could not refresh the completed trace.')
            })
        })
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Trace unavailable.')
      }
    }
    void load()
    return () => {
      active = false
      events?.close()
      setConnected(false)
    }
  }, [runId, request, workspaceId, revision, onComplete])
  return (
    <div className="space-y-4">
      {error && (
        <Alert>
          <AlertDescription role="status">
            {error}
            <button className="underline" onClick={() => retry((n) => n + 1)}>
              Retry
            </button>
          </AlertDescription>
        </Alert>
      )}
      {!detail && !error && <ListSkeleton />}
      {detail && (
        <div aria-live="polite">
          {detail.status === 'RUNNING' ? (
            <p role="status">Checking evidence…</p>
          ) : detail.steps.some((s) => s.provider === 'fixture') ? (
            <Handoff run={detail} />
          ) : (
            <Panel title={detail.status.replaceAll('_', ' ')}>{detail.summary}</Panel>
          )}
        </div>
      )}
      <details className="space-y-3">
        <summary className="cursor-pointer py-3 text-sm focus-visible:ring-2">
          Trace and stored evidence
        </summary>
        <Panel title="Resolution trace">
          <div className="text-muted-foreground mb-4 flex items-center gap-2 text-xs">
            <Activity size={12} />
            <span>{connected ? 'Live · receiving steps' : 'Durable replay'}</span>
            {detail && <StatusPill>{detail.status}</StatusPill>}
          </div>
          {detail?.mode === 'demo' && (
            <p className="border-primary/30 bg-primary/10 mb-4 rounded border p-3 text-xs">
              DEMO FIXTURE · Synthetic reference events. No business action was executed.
            </p>
          )}
          <Accordion type="multiple" className="space-y-2">
            {detail?.steps.map((step) => (
              <AccordionItem
                key={step.id}
                value={step.id}
                className="border-border rounded-md border px-3"
              >
                <AccordionTrigger className="gap-2 py-3 text-xs hover:no-underline">
                  <span className="flex min-w-0 flex-wrap items-center gap-2">
                    <span className="text-muted-foreground w-5 font-mono">
                      {String(step.sequence).padStart(2, '0')}
                    </span>
                    <span className="font-medium">{step.kind.replaceAll('_', ' ')}</span>
                    <StatusPill>{step.status}</StatusPill>
                  </span>
                </AccordionTrigger>
                <AccordionContent>
                  <div className="border-border space-y-3 border-t py-3">
                    <p className="text-muted-foreground font-mono text-[10px]">
                      {step.promptVersion ?? 'deterministic'} · {step.provider ?? 'no provider'} ·{' '}
                      {step.model ?? 'no model'}
                      <br />
                      {step.inputTokens + step.outputTokens} tokens · {step.costCredits.toFixed(4)}{' '}
                      credits · {step.latencyMs}ms
                    </p>
                    <p className="text-muted-foreground break-all font-mono text-[10px]">
                      Input hash: {step.inputHash}
                    </p>
                    <Raw title="Input (redacted)" value={step.input} />
                    {step.kind === 'KNOWLEDGE_SYNTHESIS' && step.status === 'SUCCEEDED' && (
                      <KnowledgeExcerpts output={step.output} evidence={detail?.evidence ?? []} />
                    )}
                    <Raw title="Output (redacted)" value={step.output} />
                  </div>
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
          {detail && (
            <div className="border-border text-muted-foreground mt-4 border-t pt-4 text-xs leading-5">
              <p>{detail.summary ?? 'Investigation in progress.'}</p>
              <p className="mt-2 font-mono text-[10px]">
                {detail.tokenCount.toLocaleString()} tokens · {detail.costCredits.toFixed(4)}{' '}
                credits · L0 shadow
              </p>
            </div>
          )}
        </Panel>
        <Panel title="Evidence store">
          {detail?.evidence.length ? (
            <Accordion type="multiple">
              {detail.evidence.map((evidence) => (
                <AccordionItem key={evidence.id} value={evidence.id}>
                  <AccordionTrigger className="font-mono text-xs">
                    {evidence.tool} · {evidence.id.slice(-8)}
                  </AccordionTrigger>
                  <AccordionContent>
                    <Raw title="Arguments" value={evidence.args} />
                    <Raw title="Result (redacted)" value={evidence.result} />
                  </AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          ) : (
            <p className="text-muted-foreground text-xs">No live tool evidence in this run.</p>
          )}
        </Panel>
      </details>
    </div>
  )
}

function KnowledgeExcerpts({
  output,
  evidence,
}: {
  output: unknown
  evidence: v1.runs.RunDetail['evidence']
}) {
  if (
    !output ||
    typeof output !== 'object' ||
    !('claims' in output) ||
    !Array.isArray(output.claims)
  )
    return null
  const hits = evidence.flatMap((item) => {
    return knowledgeCitations(item.result)
  })
  return (
    <div className="space-y-3">
      <p className="text-muted-foreground text-xs">
        Source excerpts for human review. These quotations remain untrusted source text.
      </p>
      {output.claims.map((claim: unknown, index: number) => {
        if (
          !claim ||
          typeof claim !== 'object' ||
          !('text' in claim) ||
          !('chunkId' in claim) ||
          typeof claim.text !== 'string' ||
          typeof claim.chunkId !== 'string'
        )
          return null
        const source = hits.find((hit) => hit.id === claim.chunkId)
        return (
          <blockquote key={index} className="rounded border p-3 text-sm">
            <p className="whitespace-pre-wrap">{claim.text}</p>
            <footer className="text-muted-foreground mt-2 break-all text-xs">
              {source?.title ?? 'Source'} · {source?.sourceRef} · Citation: {claim.chunkId}
            </footer>
          </blockquote>
        )
      })}
    </div>
  )
}

/** Keep client citation rendering independent of server-only contract imports. */
function knowledgeCitations(
  value: unknown,
): Array<{ id: string; title: string; sourceRef: string | null }> {
  if (!value || typeof value !== 'object' || !('hits' in value) || !Array.isArray(value.hits))
    return []
  return value.hits.flatMap((hit: unknown) => {
    if (
      !hit ||
      typeof hit !== 'object' ||
      !('id' in hit) ||
      typeof hit.id !== 'string' ||
      !('title' in hit) ||
      typeof hit.title !== 'string' ||
      !('sourceRef' in hit) ||
      (hit.sourceRef !== null && typeof hit.sourceRef !== 'string')
    )
      return []
    return [{ id: hit.id, title: hit.title, sourceRef: hit.sourceRef }]
  })
}

function Raw({ title, value }: { title: string; value: unknown }) {
  return (
    <div className="mt-2">
      <p className="text-muted-foreground mb-1 text-[10px] uppercase">{title}</p>
      <pre className="bg-background max-h-80 overflow-auto whitespace-pre-wrap break-all rounded p-3 font-mono text-[11px] leading-5">
        {JSON.stringify(value, null, 2)}
      </pre>
    </div>
  )
}
