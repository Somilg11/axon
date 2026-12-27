'use client'
import { useState } from 'react'
import type { v1 } from '@axon/contracts'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { FormChoice } from '@/components/ui/form-choice'
import { useSession } from './session'

export function BotForm({
  bot,
  policies,
  onSaved,
}: {
  bot?: v1.bots.Bot
  policies: v1.knowledge.KnowledgeDocument[]
  onSaved: (bot: v1.bots.Bot) => void
}) {
  const { request } = useSession()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  return (
    <form
      className="mt-4 space-y-4"
      onSubmit={(e) => {
        e.preventDefault()
        const data = Object.fromEntries(new FormData(e.currentTarget))
        setBusy(true)
        setError('')
        void request<v1.bots.Bot>(bot ? '/bots/' + bot.id : '/bots', {
          method: 'POST',
          body: JSON.stringify(data),
        })
          .then(onSaved)
          .catch((err) => setError(err instanceof Error ? err.message : 'Could not save bot.'))
          .finally(() => setBusy(false))
      }}
    >
      <label className="grid gap-2 text-xs">
        Bot name
        <Input
          name="name"
          autoFocus
          defaultValue={bot?.name}
          required
          maxLength={60}
          placeholder="Delivery support"
        />
      </label>
      <label className="grid gap-2 text-xs">
        Reply instruction
        <FormChoice
          name="instruction"
          label="Reply instruction"
          defaultValue={bot?.instruction ?? 'Keep it brief'}
          options={['Keep it brief', 'Use a friendly greeting'].map((label) => ({
            label,
            value: label,
          }))}
        />
      </label>
      <label className="grid gap-2 text-xs">
        Published policy
        <FormChoice
          label="Published policy"
          name="documentId"
          required
          defaultValue={bot?.documentId}
          options={policies.map((p) => ({ value: p.id, label: p.title + ' · ' + p.sourceRef }))}
        />
      </label>
      <p className="text-muted-foreground text-xs leading-5">
        This bot quotes only this published version. Update its selection after publishing a new
        version.
      </p>
      {error && (
        <p role="alert" className="text-(--danger-text) text-sm">
          {error}
        </p>
      )}
      <Button disabled={busy || !policies.length}>
        {busy ? 'Saving…' : bot ? 'Save changes' : 'Create bot'}
      </Button>
    </form>
  )
}
