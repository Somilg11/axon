'use client'

import { useState, type FormEvent } from 'react'
import type { v1 } from '@axon/contracts'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useSession } from './session'

/** Operators supply policy context explicitly until order-bound policy authority arrives in Phase 8. */
export function KnowledgeRunForm({
  conversationId,
  onStarted,
}: {
  conversationId: string
  onStarted(id: string): void
}) {
  const { request } = useSession()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const fields = new FormData(event.currentTarget)
    setBusy(true)
    setError('')
    try {
      const run = await request<v1.runs.Run>('/runs', {
        method: 'POST',
        body: JSON.stringify({
          conversationId,
          mode: 'knowledge',
          knowledge: {
            query: fields.get('query'),
            jurisdiction: fields.get('jurisdiction'),
            productLine: fields.get('productLine'),
            asOf: new Date(`${String(fields.get('asOf'))}T00:00:00.000Z`).toISOString(),
          },
        }),
      })
      onStarted(run.id)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Knowledge run failed.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <details className="mb-4 rounded-lg border p-3">
      <summary className="cursor-pointer text-sm focus-visible:ring-2">
        Search policy manually
      </summary>
      <p className="text-muted-foreground my-3 text-xs">
        Prepare cited source excerpts for review. Enter the policy context explicitly. No message is
        sent or action executed.
      </p>
      <form onSubmit={(event) => void submit(event)} className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1 sm:col-span-2">
          <Label htmlFor="knowledge-query">Question or error code</Label>
          <Input id="knowledge-query" name="query" maxLength={1000} required />
        </div>
        <div className="space-y-1">
          <Label htmlFor="knowledge-date">Order date (UTC)</Label>
          <Input id="knowledge-date" name="asOf" type="date" required />
        </div>
        <div className="space-y-1">
          <Label htmlFor="knowledge-jurisdiction">Jurisdiction</Label>
          <Input
            id="knowledge-jurisdiction"
            name="jurisdiction"
            maxLength={64}
            defaultValue="IN"
            required
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="knowledge-product">Product line</Label>
          <Input
            id="knowledge-product"
            name="productLine"
            maxLength={128}
            defaultValue="store"
            required
          />
        </div>
        <Button className="self-end" disabled={busy}>
          {busy ? 'Starting…' : 'Prepare knowledge trace'}
        </Button>
        {error && (
          <p role="alert" className="text-destructive text-sm sm:col-span-2">
            {error}
          </p>
        )}
      </form>
    </details>
  )
}
