'use client'
import Link from 'next/link'
import {
  Sheet,
  SheetTrigger,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from '@/components/ui/sheet'
import styles from './workspace.module.css'
import { PageHeading } from './page-heading'

import { useRef, useState, type FormEvent } from 'react'
import type { v1 } from '@axon/contracts'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import { useSession } from './session'
import { useData } from './data'
import { Skeleton } from '@/components/ui/skeleton'
import { DataError } from './states'
import { KnowledgeSources } from './knowledge-sources'

type Document = v1.knowledge.KnowledgeDocument
type SearchResult = v1.knowledge.KnowledgeSearchResult

/** Workspace remounts discard pending previews and editor state when the operator changes scope. */
export function Knowledge() {
  const { workspaceId } = useSession()
  return <KnowledgeWorkspace key={workspaceId} />
}

function KnowledgeWorkspace() {
  const { request } = useSession()
  const documents = useData<{ data: Document[] }>('/knowledge')
  const [adding, setAdding] = useState(false)
  const [publishing, setPublishing] = useState(false)
  const [searching, setSearching] = useState(false)
  const [publishError, setPublishError] = useState('')
  const [searchError, setSearchError] = useState('')
  const [notice, setNotice] = useState('')
  const [result, setResult] = useState<SearchResult | null>(null)
  const [jurisdiction, setJurisdiction] = useState('IN')
  const [productLine, setProductLine] = useState('store')
  const previewRevision = useRef(0)
  function invalidatePreview() {
    previewRevision.current++
    setResult(null)
  }

  async function publish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (publishing) return
    const form = event.currentTarget
    const fields = new FormData(form)
    const read = (name: string) => String(fields.get(name) ?? '')
    const constraints: v1.knowledge.PolicyConstraints = {}
    if (read('refundCap')) constraints.max_auto_refund_inr = Number(read('refundCap'))
    if (read('refundWindow')) constraints.refund_window_days = Number(read('refundWindow'))
    setPublishing(true)
    setPublishError('')
    setNotice('')
    try {
      const doc = await request<Document>('/knowledge', {
        method: 'POST',
        headers: { 'idempotency-key': crypto.randomUUID() },
        body: JSON.stringify({
          title: read('title'),
          sourceRef: read('sourceRef'),
          content:
            read('content') +
            (Object.keys(constraints).length
              ? `\n\n\`\`\`axon-constraints\n${JSON.stringify(constraints)}\n\`\`\``
              : ''),
          effectiveFrom: new Date(`${read('effectiveFrom')}T00:00:00.000Z`).toISOString(),
          effectiveTo: read('effectiveTo')
            ? new Date(`${read('effectiveTo')}T00:00:00.000Z`).toISOString()
            : null,
          metadata: { docType: 'policy', jurisdiction, productLine },
        }),
      })
      setNotice(
        `${doc.title} saved as a draft with ${doc.chunkCount} passages. Review its rules before publication.`,
      )
      documents.reload()
      setAdding(false)
    } catch (error) {
      setPublishError(error instanceof Error ? error.message : 'Publication failed.')
    } finally {
      setPublishing(false)
    }
  }

  async function preview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (searching) return
    const fields = new FormData(event.currentTarget)
    const revision = ++previewRevision.current
    setSearching(true)
    setSearchError('')
    setResult(null)
    try {
      const response = await request<SearchResult>('/knowledge/search', {
        method: 'POST',
        body: JSON.stringify({
          query: fields.get('query'),
          jurisdiction,
          productLine,
          limit: 5,
          asOf: new Date(`${String(fields.get('asOf'))}T00:00:00.000Z`).toISOString(),
        }),
      })
      if (revision === previewRevision.current) setResult(response)
    } catch (error) {
      if (revision === previewRevision.current)
        setSearchError(error instanceof Error ? error.message : 'Preview failed.')
    } finally {
      setSearching(false)
    }
  }

  return (
    <div className="workspace-page space-y-4">
      <PageHeading
        title="Knowledge"
        description="Publish the support policies your bots can quote."
        action={
          <Sheet
            open={adding}
            onOpenChange={(next) => {
              if (!publishing) setAdding(next)
            }}
          >
            <SheetTrigger asChild>
              <Button data-tour="add-policy">Add policy</Button>
            </SheetTrigger>
            <SheetContent className={styles.overlay + ' w-full overflow-y-auto p-5 sm:max-w-xl'}>
              <SheetHeader className="px-0">
                <SheetTitle>Add a policy</SheetTitle>
                <SheetDescription>
                  Save a draft, then review and publish it before a bot can use it.
                </SheetDescription>
              </SheetHeader>{' '}
              <div className="grid max-w-xl gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="jurisdiction">Jurisdiction</Label>
                  <Input
                    id="jurisdiction"
                    value={jurisdiction}
                    onChange={(e) => {
                      setJurisdiction(e.target.value)
                      invalidatePreview()
                    }}
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="productLine">Product line</Label>
                  <Input
                    id="productLine"
                    value={productLine}
                    onChange={(e) => {
                      setProductLine(e.target.value)
                      invalidatePreview()
                    }}
                    required
                  />
                </div>
              </div>
              <div className="mt-4">
                <form onSubmit={(event) => void publish(event)} className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="title">Title</Label>
                    <Input id="title" name="title" maxLength={300} required />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="sourceRef">Source version</Label>
                    <Input
                      id="sourceRef"
                      name="sourceRef"
                      placeholder="refund-policy-v1"
                      maxLength={500}
                      required
                    />
                    <p className="text-muted-foreground text-xs">
                      Use a new reference for each revision. Published versions cannot be
                      overwritten.
                    </p>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-2">
                      <Label htmlFor="effectiveFrom">Effective from (UTC)</Label>
                      <Input id="effectiveFrom" name="effectiveFrom" type="date" required />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="effectiveTo">Effective until (UTC, exclusive)</Label>
                      <Input id="effectiveTo" name="effectiveTo" type="date" />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="content">Policy text</Label>
                    <Textarea id="content" name="content" rows={8} maxLength={190_000} required />
                  </div>
                  <fieldset className="space-y-3 rounded-lg border p-3">
                    <legend className="px-1 text-sm">Optional refund rules</legend>
                    <p className="text-muted-foreground text-xs">
                      Enter approved policy values. Search results cannot change these rules.
                    </p>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="space-y-2">
                        <Label htmlFor="refundCap">Automatic refund cap (INR)</Label>
                        <Input
                          id="refundCap"
                          name="refundCap"
                          type="number"
                          min={0}
                          max={10_000_000}
                          step={1}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="refundWindow">Refund window (days)</Label>
                        <Input
                          id="refundWindow"
                          name="refundWindow"
                          type="number"
                          min={0}
                          max={3650}
                          step={1}
                        />
                      </div>
                    </div>
                  </fieldset>
                  {publishError && (
                    <p role="alert" className="text-destructive text-sm">
                      {publishError}
                    </p>
                  )}
                  {notice && (
                    <p role="status" className="text-sm">
                      {notice}
                    </p>
                  )}
                  <Button
                    disabled={publishing || !jurisdiction.trim() || !productLine.trim()}
                    type="submit"
                  >
                    {publishing ? 'Indexing…' : 'Save draft'}
                  </Button>
                </form>
              </div>
            </SheetContent>
          </Sheet>
        }
      />
      {documents.data && !documents.data.data.length && !documents.error && (
        <div className="border-border bg-card rounded-lg border p-4 text-sm">
          <strong>Start with your support FAQ</strong>
          <p className="text-muted-foreground mt-1">
            Give each topic a Markdown heading. Add a delivery or pickup policy, save the draft,
            review the text and publish it.
          </p>
        </div>
      )}
      {!documents.data && !documents.error && <Skeleton className="h-[60px]" />}
      {documents.data?.data.some((d) => d.status === 'PUBLISHED') && (
        <div className="border-border bg-card flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3 text-sm">
          <p>Published knowledge is ready to use.</p>
          <Button asChild variant="outline">
            <Link href="/bots">Set up your bot</Link>
          </Button>
        </div>
      )}
      {documents.error && <DataError message={documents.error} retry={documents.reload} />}
      <div className="space-y-4">
        <div className="space-y-4">
          <KnowledgeSources
            onChange={() => {
              documents.reload()
              invalidatePreview()
            }}
            documents={documents.data?.data}
            loading={!documents.data && !documents.error}
          />
          <details className="surface p-4">
            <summary className="text-muted-foreground cursor-pointer text-xs">
              Advanced · Test policy retrieval
            </summary>{' '}
            <Card>
              <CardHeader>
                <CardTitle>Test policy retrieval</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <form onSubmit={(event) => void preview(event)} className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="query">Customer question or error code</Label>
                    <Input
                      id="query"
                      name="query"
                      maxLength={1000}
                      required
                      onChange={invalidatePreview}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="asOf">Order date (UTC)</Label>
                    <Input
                      id="asOf"
                      name="asOf"
                      type="date"
                      required
                      onChange={invalidatePreview}
                    />
                  </div>
                  <Button
                    type="submit"
                    disabled={searching || !jurisdiction.trim() || !productLine.trim()}
                  >
                    {searching ? 'Searching…' : 'Preview evidence'}
                  </Button>
                </form>
                {searchError && (
                  <p role="alert" className="text-destructive text-sm">
                    {searchError}
                  </p>
                )}
                {result && (
                  <div aria-live="polite" className="space-y-4">
                    <p className="text-sm">
                      {result.grounded
                        ? 'Relevant evidence retrieved. These passages do not validate a drafted answer.'
                        : 'Insufficient evidence. Route this question to human review.'}
                    </p>
                    {result.hits.map((hit) => (
                      <article key={hit.id} className="space-y-2 rounded-lg border p-4">
                        <h3 className="font-medium">{hit.title}</h3>
                        <p className="text-muted-foreground break-all text-xs">
                          {hit.sourceRef} · {hit.heading || 'Document'} · relevance{' '}
                          {hit.score.toFixed(2)}
                        </p>
                        <blockquote className="whitespace-pre-wrap text-sm">
                          {hit.content}
                        </blockquote>
                        <p className="text-muted-foreground break-all text-xs">
                          Citation: {hit.id}
                        </p>
                        {hit.constraints.max_auto_refund_inr !== undefined && (
                          <Badge variant="outline">
                            Refund cap: INR {hit.constraints.max_auto_refund_inr}
                          </Badge>
                        )}
                        {hit.constraints.refund_window_days !== undefined && (
                          <Badge variant="outline">
                            Window: {hit.constraints.refund_window_days} days
                          </Badge>
                        )}
                      </article>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </details>{' '}
        </div>
      </div>
    </div>
  )
}
