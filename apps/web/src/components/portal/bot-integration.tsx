'use client'
import { useEffect, useState } from 'react'
import { Panel } from '@axon/ui'
import type { v1 } from '@axon/contracts'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import {
  Accordion,
  AccordionItem,
  AccordionTrigger,
  AccordionContent,
} from '@/components/ui/accordion'
import { useBot } from './bot-workspace'
import { useSession } from './session'
import { useData } from './data'
const example = `// Your authenticated business server, never browser code.
const response = await fetch("http://127.0.0.1:4000/v1/chat", {
 method: "POST", redirect: "error",
 headers: {
  "Authorization": "Bearer " + process.env.AXON_INTEGRATION_KEY,
  "Content-Type": "application/json"
 },
 body: JSON.stringify({
  customer: authenticatedCustomer.id,
  session: supportThread.id,
  requestId: message.uuid,
  question: message.text
 })
})
if (!response.ok) throw new Error("Support unavailable")
const { answer, outcome, citations } = await response.json()`

/** The one-time secret lives only on this route and is cleared when configuration opens or navigation unmounts it. */
export function BotIntegration() {
  const { bot, refresh, secretEpoch } = useBot()
  const { request } = useSession()
  const traffic = useData<v1.bots.Usage>('/bots/usage?days=30')
  const received = traffic.data?.groups
    .filter((row) => row.botId === bot.id && row.source === 'Integration')
    .reduce((n, row) => n + row.messages, 0)
  const [secret, show] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, fail] = useState('')
  const [notice, notify] = useState('')
  useEffect(() => show(''), [secretEpoch])
  async function action(fn: () => Promise<void>) {
    setBusy(true)
    fail('')
    notify('')
    try {
      await fn()
    } catch (err) {
      fail(err instanceof Error ? err.message : 'Please try again.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="space-y-4">
      <section className="surface flex flex-wrap items-center justify-between gap-3 p-4">
        <div>
          <h2 className="font-medium">
            {traffic.error
              ? 'Connection activity unavailable'
              : received === undefined
                ? 'Checking connection activity…'
                : received
                  ? 'Integration traffic received'
                  : 'Awaiting integration traffic'}
          </h2>
          <p className="text-muted-foreground mt-1 text-xs leading-5">
            {traffic.error
              ? 'Activity is unavailable. Key state is shown below.'
              : received === undefined
                ? 'Loading saved activity.'
                : received +
                  ' accepted integration messages in the last 30 days. Issuing a key alone does not confirm a connection.'}
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={traffic.reload}>
          Refresh activity
        </Button>
      </section>
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(260px,2fr)]">
        <div data-tour="integration-key">
          <Panel title="Server key">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={bot.prefix ? 'success' : 'outline'}>
                {bot.prefix ? 'Key active' : bot.revoked ? 'Key revoked' : 'No key issued'}
              </Badge>
              {bot.prefix && <span className="text-muted-foreground text-xs">{bot.prefix}…</span>}
            </div>
            <form
              className="my-4 grid max-w-sm gap-3"
              onSubmit={(e) => {
                e.preventDefault()
                const form = e.currentTarget
                const password = new FormData(form).get('password')
                const type =
                  (e.nativeEvent as SubmitEvent).submitter?.getAttribute('value') ?? 'rotate'
                if (
                  bot.prefix &&
                  !window.confirm('The current key will stop working immediately. Continue?')
                )
                  return
                form.reset()
                show('')
                void action(async () => {
                  const result = await request<{ key: string | null }>('/bots/' + bot.id + '/key', {
                    method: 'POST',
                    body: JSON.stringify({ action: type, password }),
                  })
                  show(result.key ?? '')
                  refresh()
                  notify(
                    result.key
                      ? 'Key issued. Copy it now and keep it on your server.'
                      : 'Key revoked.',
                  )
                })
              }}
            >
              <label className="grid gap-2 text-xs">
                Confirm account password
                <Input name="password" required type="password" autoComplete="current-password" />
              </label>
              <div className="flex flex-wrap gap-2">
                <Button disabled={busy} value="rotate">
                  {busy ? 'Working…' : bot.prefix ? 'Rotate key' : 'Issue key'}
                </Button>
                {bot.prefix && (
                  <Button variant="outline" disabled={busy} value="revoke">
                    Revoke key
                  </Button>
                )}
              </div>
            </form>
            {error && (
              <p role="alert" className="text-sm text-red-300">
                {error}
              </p>
            )}
            {notice && (
              <p role="status" className="my-2 text-xs">
                {notice}
              </p>
            )}
            {secret && (
              <div className="border-border bg-muted/30 space-y-3 rounded-lg border p-3">
                <strong className="text-xs">Shown once · server use only</strong>
                <Input type="password" readOnly aria-label="One-time key" value={secret} />
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    onClick={() =>
                      void action(async () => {
                        await navigator.clipboard.writeText(secret)
                        show('')
                        notify('Key copied. Store it on your server.')
                      })
                    }
                  >
                    Copy key
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => show('')}>
                    Dismiss
                  </Button>
                </div>
              </div>
            )}
            <Accordion type="single" collapsible className="border-border mt-4 border-t">
              <AccordionItem value="request">
                <AccordionTrigger className="py-3 text-xs">Server request example</AccordionTrigger>
                <AccordionContent>
                  <pre className="my-3 overflow-x-auto whitespace-pre text-xs leading-5">
                    {example}
                  </pre>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      void action(async () => {
                        await navigator.clipboard.writeText(example)
                        notify('Example copied.')
                      })
                    }
                  >
                    Copy example
                  </Button>
                </AccordionContent>
              </AccordionItem>
            </Accordion>
          </Panel>
        </div>
        <Panel title="Connect your app">
          <ol className="space-y-4 text-sm leading-6">
            <li>
              <strong className="font-medium">1. Store the key on your backend</strong>
              <p className="text-muted-foreground">
                Issue a key with password confirmation. Never place it in a browser bundle, URL or
                public environment variable.
              </p>
            </li>
            <li>
              <strong className="font-medium">2. Send an authenticated question</strong>
              <p className="text-muted-foreground">
                Your server supplies the customer and session mapping. Reuse the message UUID when
                retrying the same question.
              </p>
            </li>
            <li>
              <strong className="font-medium">3. Render the outcome in your app</strong>
              <p className="text-muted-foreground">
                Display the answer and citation, or route an explicit handoff to your team. Review
                accepted traffic on this bot’s Usage page.
              </p>
            </li>
          </ol>
          <p className="border-border text-muted-foreground mt-4 border-t pt-3 text-xs leading-5">
            Local example · docs/demo.md. Bot requests remain read-only. No refunds, order changes
            or real customer messages are executed.
          </p>
        </Panel>
      </div>
    </div>
  )
}
