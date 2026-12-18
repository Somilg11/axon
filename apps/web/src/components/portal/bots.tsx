'use client'
import { Badge } from '@/components/ui/badge'
import {
  Accordion,
  AccordionItem,
  AccordionTrigger,
  AccordionContent,
} from '@/components/ui/accordion'
import { Choice } from '@/components/ui/choice'
import { FormChoice } from '@/components/ui/form-choice'
import { Tabs, TabsList, TabsContent, TabsTrigger } from '@/components/ui/tabs'
import { useState } from 'react'
import Link from 'next/link'
import type { v1 } from '@axon/contracts'
import { Panel } from '@axon/ui'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useData } from './data'
import { useSession } from './session'
import { DataError, ListSkeleton } from './states'

import { Playground } from './bot-playground'
import { Activity } from './bot-activity'
const example = `// Run on your server after authenticating the customer.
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

export function Bots() {
  const bots = useData<{ data: v1.bots.Bot[] }>('/bots')
  const docs = useData<{ data: v1.knowledge.KnowledgeDocument[] }>('/knowledge')
  const [id, choose] = useState('')
  const [secret, show] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, fail] = useState('')
  const [notice, notify] = useState('')
  const [tab, setTab] = useState('Integration')
  const { request } = useSession()
  const list = bots.data?.data ?? []
  const bot = id === 'new' ? undefined : (list.find((b) => b.id === id) ?? list[0])
  const policies =
    docs.data?.data.filter(
      (d) =>
        d.status === 'PUBLISHED' &&
        d.chunkCount &&
        d.metadata.productLine &&
        d.metadata.jurisdiction,
    ) ?? []
  const path = '/bots/' + bot?.id
  function change(next: string) {
    show('')
    choose(next)
    setTab('Integration')
    fail('')
    notify('')
  }
  async function act(fn: () => Promise<void>) {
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
  const post = <T,>(url: string, body: unknown) =>
    request<T>(url, { method: 'POST', body: JSON.stringify(body) })
  const settings = (
    <Panel title={bot ? 'Bot settings' : 'Create your bot'}>
      <form
        key={bot?.id ?? 'new'}
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault()
          const fields = Object.fromEntries(new FormData(e.currentTarget))
          void act(async () => {
            const saved = await post<v1.bots.Bot>(bot ? path : '/bots', fields)
            change(saved.id)
            notify('Bot saved.')
            bots.reload()
          })
        }}
      >
        <label className="block">
          Bot name
          <Input
            name="name"
            required
            maxLength={60}
            defaultValue={bot?.name}
            placeholder="Basil delivery help"
          />
        </label>
        <label className="block">
          Reply instruction
          <FormChoice
            label="Reply instruction"
            name="instruction"
            defaultValue={bot?.instruction ?? 'Keep it brief'}
            options={['Keep it brief', 'Use a friendly greeting'].map((label) => ({
              value: label,
              label,
            }))}
          />
        </label>
        <label className="block">
          Published policy
          <FormChoice
            required
            label="Published policy"
            name="documentId"
            defaultValue={bot?.documentId}
            options={policies.map((d) => ({
              value: d.id,
              label: d.title + ' · ' + d.sourceRef,
            }))}
          />
        </label>
        <p className="text-muted-foreground text-xs leading-5">
          Choose a customer-safe FAQ with one sentence per section. Only this version can supply
          answers.{' '}
          <Link href="/knowledge" className="underline">
            Publish a policy
          </Link>
        </p>
        <Button disabled={busy || !policies.length}>{bot ? 'Save changes' : 'Create bot'}</Button>
      </form>
    </Panel>
  )
  if (bots.error || docs.error)
    return (
      <DataError
        message={bots.error || docs.error || ''}
        retry={() => {
          bots.reload()
          docs.reload()
        }}
      />
    )
  if (!bots.data || !docs.data) return <ListSkeleton />
  return (
    <div className="workspace-page space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-base font-medium">Support bots</h1>
          <p className="text-muted-foreground">Connect a published policy to your app.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {list.length > 0 && (
            <Choice
              workspace
              disabled={busy}
              label="Current bot"
              value={bot?.id ?? 'new'}
              onChange={change}
              className="w-44"
              options={[
                ...(!bot ? [{ value: 'new', label: 'New bot' }] : []),
                ...list.map((b) => ({ value: b.id, label: b.name })),
              ]}
            />
          )}
          {bot && (
            <Button variant="outline" disabled={busy} onClick={() => change('new')}>
              New bot
            </Button>
          )}
        </div>
      </header>
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      <div>
        <div className="min-w-0">
          {bot ? (
            <Tabs
              key={bot.id}
              value={tab}
              onValueChange={(v) => {
                show('')
                setTab(v)
              }}
              className="min-w-0"
            >
              <TabsList className="mb-2 grid w-full grid-cols-4">
                {['Integration', 'Playground', 'Usage', 'Settings'].map((label) => (
                  <TabsTrigger
                    disabled={busy}
                    key={label}
                    value={label}
                    className="text-xs sm:text-sm"
                  >
                    {label}
                  </TabsTrigger>
                ))}
              </TabsList>
              <TabsContent value="Settings">
                <div className="max-w-xl"> {settings}</div>
              </TabsContent>
              <TabsContent value="Integration" className="min-w-0">
                <div className="max-w-2xl">
                  <Panel title="Server integration">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={bot.prefix ? 'success' : 'outline'}>
                        {bot.prefix ? 'Key active' : bot.revoked ? 'Key revoked' : 'No key issued'}
                      </Badge>
                      {bot.prefix && (
                        <span className="text-muted-foreground text-xs">{bot.prefix}…</span>
                      )}
                    </div>
                    <form
                      className="my-4 grid max-w-sm gap-3"
                      onSubmit={(e) => {
                        e.preventDefault()
                        const form = e.currentTarget
                        const password = new FormData(form).get('password')
                        const action =
                          (e.nativeEvent as SubmitEvent).submitter?.getAttribute('value') ??
                          'rotate'
                        if (
                          bot.prefix &&
                          !window.confirm(
                            'The current key will stop working immediately. Continue?',
                          )
                        )
                          return
                        form.reset()
                        show('')
                        void act(async () => {
                          const result = await post<{ key: string | null }>(path + '/key', {
                            action,
                            password,
                          })
                          show(result.key ?? '')
                          choose(bot.id)
                          bots.reload()
                        })
                      }}
                    >
                      <label className="grid gap-2 text-xs">
                        Confirm account password
                        <Input
                          name="password"
                          required
                          type="password"
                          autoComplete="current-password"
                        />
                      </label>
                      <div className="flex flex-wrap gap-2">
                        <Button disabled={busy} value="rotate">
                          {bot.prefix ? 'Rotate key' : 'Issue key'}
                        </Button>
                        {bot.prefix && (
                          <Button disabled={busy} variant="outline" value="revoke">
                            Revoke key
                          </Button>
                        )}
                      </div>
                    </form>
                    {secret && (
                      <div className="bg-muted space-y-2 rounded-lg p-3">
                        <strong>Shown once · keep on your server</strong>
                        <Input readOnly aria-label="One-time key" type="password" value={secret} />
                        <Button
                          size="sm"
                          onClick={() =>
                            void act(async () => {
                              await navigator.clipboard.writeText(secret)
                              notify('Key copied. Store it on your server.')
                              show('')
                            })
                          }
                        >
                          Copy key
                        </Button>{' '}
                        <Button variant="outline" size="sm" onClick={() => show('')}>
                          Dismiss
                        </Button>
                      </div>
                    )}
                    <Accordion type="single" collapsible className="border-border mt-4 border-t">
                      <AccordionItem value="request">
                        <AccordionTrigger className="py-3 text-xs">
                          Server request example
                        </AccordionTrigger>
                        <AccordionContent>
                          <pre className="my-3 overflow-x-auto text-xs">{example}</pre>
                          <Button
                            variant="outline"
                            onClick={() =>
                              void act(async () => {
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
              </TabsContent>
              <TabsContent value="Playground">
                <Playground bot={bot} />
              </TabsContent>
              <TabsContent className="min-w-0" value="Usage">
                <Activity path={path} />
              </TabsContent>
            </Tabs>
          ) : (
            settings
          )}
        </div>
      </div>
    </div>
  )
}
