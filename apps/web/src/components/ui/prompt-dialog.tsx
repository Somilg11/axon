'use client'

import { useState, type ReactNode, type FormEvent } from 'react'
import { Loader2 } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from './dialog'
import { Button } from './button'
import { Input } from './input'
import { Textarea } from './textarea'
import { Label } from './label'
import { Alert, AlertDescription } from './alert'

/** Reusable labelled dialog keeps focus and validation feedback inside the current task. */
export function PromptDialog({
  trigger,
  title,
  description,
  label,
  submitLabel,
  minLength = 1,
  multiline = false,
  onSubmit,
}: {
  trigger: ReactNode
  title: string
  description: string
  label: string
  submitLabel: string
  minLength?: number
  multiline?: boolean
  onSubmit(value: string): Promise<void> | void
}) {
  const [open, setOpen] = useState(false)
  const [value, setValue] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (value.trim().length < minLength) {
      setError(`Enter at least ${minLength} characters.`)
      return
    }
    setBusy(true)
    setError('')
    try {
      await onSubmit(value.trim())
      setOpen(false)
      setValue('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Try again.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!busy) {
          setOpen(next)
          setError('')
        }
      }}
    >
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="dialog-value">{label}</Label>
            {multiline ? (
              <Textarea
                id="dialog-value"
                value={value}
                onChange={(e) => setValue(e.target.value)}
                required
                minLength={minLength}
                maxLength={500}
                rows={4}
                autoFocus
              />
            ) : (
              <Input
                id="dialog-value"
                value={value}
                onChange={(e) => setValue(e.target.value)}
                required
                minLength={minLength}
                maxLength={100}
                autoFocus
              />
            )}
          </div>
          {error && (
            <Alert variant="destructive">
              <AlertDescription role="alert">{error}</AlertDescription>
            </Alert>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy && <Loader2 className="animate-spin" />}
              {submitLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
