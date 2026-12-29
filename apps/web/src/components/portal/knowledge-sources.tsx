'use client'
import { ListSkeleton } from './states'
import { useState } from 'react'
import type { v1 } from '@axon/contracts'
import { Panel } from '@axon/ui'
import { Choice } from '@/components/ui/choice'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
  Sheet,
  SheetTrigger,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from '@/components/ui/sheet'
import {
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogClose,
} from '@/components/ui/dialog'
import { useSession } from './session'
import styles from './workspace.module.css'

export function KnowledgeSources({
  documents,
  loading,
  onChange,
}: {
  documents?: v1.knowledge.KnowledgeDocument[]
  loading: boolean
  onChange: () => void
}) {
  const { request } = useSession()
  const [selected, setSelected] = useState<string | null>(null)
  const [reviews, setReviews] = useState<Record<string, string>>({})
  const [predecessors, setPredecessors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function review(id: string) {
    setError('')
    try {
      const row = await request<{ content: string }>('/knowledge/' + id)
      setReviews((old) => ({ ...old, [id]: row.content }))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load policy.')
    }
  }
  async function transition(id: string, action: 'publish' | 'archive') {
    setBusy(true)
    setError('')
    try {
      await request('/knowledge/' + id + '/transitions', {
        method: 'POST',
        headers: { 'idempotency-key': crypto.randomUUID() },
        body: JSON.stringify({
          action,
          ...(action === 'publish' && predecessors[id] ? { supersedesId: predecessors[id] } : {}),
        }),
      })
      onChange()
      setSelected(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update policy.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Panel title="Policy versions" className="min-h-[274px]">
      {loading && <ListSkeleton rows={3} />}
      {!documents?.length && !loading && (
        <p className="text-muted-foreground text-sm">
          No policy versions yet. Choose Add policy to start a draft.
        </p>
      )}
      <ul className="divide-border divide-y">
        {documents?.map((doc) => (
          <Sheet
            key={doc.id}
            open={selected === doc.id}
            onOpenChange={(next) => {
              setSelected(next ? doc.id : null)
              if (next) void review(doc.id)
            }}
          >
            <li className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="font-medium">
                  {doc.title}{' '}
                  <Badge variant={doc.status === 'PUBLISHED' ? 'success' : 'outline'}>
                    {doc.status.toLowerCase()}
                  </Badge>
                </p>
                <p className="text-muted-foreground mt-1 break-all text-xs">
                  {doc.sourceRef} · {doc.chunkCount} passages
                </p>
              </div>
              <SheetTrigger asChild>
                <Button variant="outline" size="sm">
                  Review source
                </Button>
              </SheetTrigger>
            </li>
            <SheetContent className={styles.overlay + ' w-full overflow-y-auto p-5 sm:max-w-xl'}>
              <SheetHeader className="px-0">
                <SheetTitle>{doc.title}</SheetTitle>
                <SheetDescription>
                  Review the exact source before making it available to bots.
                </SheetDescription>
              </SheetHeader>
              <div className="space-y-4">
                <Badge variant={doc.status === 'PUBLISHED' ? 'success' : 'outline'}>
                  {doc.status.toLowerCase()}
                </Badge>
                <p className="text-muted-foreground text-xs">
                  {doc.effectiveFrom?.slice(0, 10) ?? 'No start date'} to{' '}
                  {doc.effectiveTo?.slice(0, 10) ?? 'no end date'} · UTC
                </p>
                {error ? (
                  <p role="alert" className="text-(--danger-text) text-sm">
                    {error}
                  </p>
                ) : !reviews[doc.id] ? (
                  <p role="status">Loading source…</p>
                ) : (
                  <blockquote className="border-border bg-muted/20 whitespace-pre-wrap rounded-md border p-4 text-sm leading-6">
                    {reviews[doc.id]}
                  </blockquote>
                )}
                <p className="text-muted-foreground text-xs">
                  {Object.entries(doc.constraints)
                    .map(([name, value]) => name.replaceAll('_', ' ') + ' · ' + value)
                    .join(' / ') || 'No additional structured rules'}
                </p>
                {doc.status === 'DRAFT' && (
                  <div className="border-border space-y-3 border-t pt-4">
                    <label className="grid gap-2 text-xs">
                      Replace a published version (optional)
                      <Choice
                        workspace
                        label="Supersede a published version"
                        className="w-full"
                        value={predecessors[doc.id] ?? ''}
                        onChange={(next) => setPredecessors((old) => ({ ...old, [doc.id]: next }))}
                        options={[
                          { value: '', label: 'Publish without supersession' },
                          ...(documents ?? [])
                            .filter((row) => row.status === 'PUBLISHED')
                            .map((row) => ({ value: row.id, label: row.sourceRef ?? row.title })),
                        ]}
                      />
                    </label>
                    <Button
                      disabled={busy || !reviews[doc.id]}
                      onClick={() => void transition(doc.id, 'publish')}
                    >
                      {busy ? 'Publishing…' : 'Publish reviewed draft'}
                    </Button>
                  </div>
                )}
                {doc.status !== 'ARCHIVED' && (
                  <Dialog>
                    <DialogTrigger asChild>
                      <Button variant="outline" disabled={busy}>
                        Archive version
                      </Button>
                    </DialogTrigger>
                    <DialogContent className={styles.overlay}>
                      <DialogHeader>
                        <DialogTitle>Archive this policy?</DialogTitle>
                        <DialogDescription>
                          Bots will no longer retrieve this version for new answers. Existing
                          transcripts keep their evidence.
                        </DialogDescription>
                      </DialogHeader>
                      <div className="flex gap-2">
                        <DialogClose asChild>
                          <Button variant="outline">Cancel</Button>
                        </DialogClose>
                        <Button disabled={busy} onClick={() => void transition(doc.id, 'archive')}>
                          Archive policy
                        </Button>
                      </div>
                    </DialogContent>
                  </Dialog>
                )}
              </div>
            </SheetContent>
          </Sheet>
        ))}
      </ul>
    </Panel>
  )
}
