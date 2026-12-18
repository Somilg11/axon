import { Choice } from '@/components/ui/choice'
import { useState } from 'react'
import type { v1 } from '@axon/contracts'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useSession } from './session'

export function KnowledgeSources({
  documents,
  loading,
  onChange,
}: {
  documents?: v1.knowledge.KnowledgeDocument[]
  loading: boolean
  onChange(): void
}) {
  const { request } = useSession()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [predecessors, setPredecessors] = useState<Record<string, string>>({})
  const [reviews, setReviews] = useState<Record<string, string>>({})
  async function review(id: string) {
    setError('')
    try {
      const result = await request<{ content: string }>(`/knowledge/${id}`)
      setReviews((value) => ({ ...value, [id]: result.content }))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Review failed.')
    }
  }
  async function transition(id: string, action: 'publish' | 'archive') {
    setBusy(true)
    setError('')
    try {
      await request(`/knowledge/${id}/transitions`, {
        method: 'POST',
        headers: { 'idempotency-key': crypto.randomUUID() },
        body: JSON.stringify({
          action,
          ...(action === 'publish' && predecessors[id] ? { supersedesId: predecessors[id] } : {}),
        }),
      })
      onChange()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Source transition failed.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle>Source versions</CardTitle>
      </CardHeader>
      <CardContent>
        {error && (
          <p role="alert" className="text-destructive text-sm">
            {error}
          </p>
        )}
        {loading && (
          <p role="status" className="text-muted-foreground text-sm">
            Loading sources…
          </p>
        )}
        {documents?.length === 0 && (
          <p className="text-muted-foreground text-sm">No sources in this workspace.</p>
        )}
        <ul className="space-y-3">
          {documents?.map((doc) => (
            <li key={doc.id} className="rounded-lg border p-3 text-sm">
              <p className="font-medium">
                {doc.title} <Badge variant="outline">{doc.status}</Badge>
              </p>
              <p className="mt-2 text-xs">
                {Object.entries(doc.constraints)
                  .map(([key, value]) => key.replaceAll('_', ' ') + ' · ' + value)
                  .join(' / ') || 'No additional rules'}
              </p>
              <Button className="mt-2" variant="outline" onClick={() => void review(doc.id)}>
                Review source
              </Button>
              {reviews[doc.id] && (
                <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap text-xs">
                  {reviews[doc.id]}
                </pre>
              )}
              {doc.status === 'DRAFT' && (
                <div className="mt-3 space-y-2">
                  <label className="block text-xs">
                    Supersede a published version (optional)
                    <Choice
                      workspace
                      label="Supersede a published version"
                      className="mt-1 w-full"
                      value={predecessors[doc.id] ?? ''}
                      onChange={(next) =>
                        setPredecessors((value) => ({ ...value, [doc.id]: next }))
                      }
                      options={[
                        { value: '', label: 'Publish without supersession' },
                        ...(documents ?? [])
                          .filter((other) => other.status === 'PUBLISHED')
                          .map((other) => ({
                            value: other.id,
                            label: other.sourceRef ?? other.title,
                          })),
                      ]}
                    />
                  </label>
                  <Button
                    disabled={busy || !reviews[doc.id]}
                    onClick={() => void transition(doc.id, 'publish')}
                  >
                    Publish reviewed draft
                  </Button>
                </div>
              )}
              {doc.status !== 'ARCHIVED' && (
                <Button
                  className="mt-2"
                  variant="outline"
                  disabled={busy}
                  onClick={() => void transition(doc.id, 'archive')}
                >
                  Archive version
                </Button>
              )}
              <p className="text-muted-foreground mt-1 break-all text-xs">
                {doc.sourceRef} · {doc.chunkCount} passages
              </p>
              <p className="text-muted-foreground mt-1 text-xs">
                {doc.effectiveFrom?.slice(0, 10) ?? 'No start date'} until{' '}
                {doc.effectiveTo?.slice(0, 10) ?? 'further notice'}
              </p>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  )
}
