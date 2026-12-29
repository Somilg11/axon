'use client'

import { useState } from 'react'
import Link from 'next/link'
import { ArrowUpRight, Code2, Copy, KeyRound, Radio, ShieldCheck } from 'lucide-react'
import { Panel } from '@axon/ui'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion'
import { botPath } from '@/lib/bot-routes'

const nodeExample = (
  endpoint: string,
) => `// Node.js, on your backend only. Set AXON_INTEGRATION_KEY first.
import { randomUUID } from 'node:crypto'

const key = process.env.AXON_INTEGRATION_KEY
if (!key) throw new Error('Set AXON_INTEGRATION_KEY first.')

// Synthetic IDs for your first test. In your app, derive them
// from the signed-in customer and a thread they own.
const message = {
  customer: 'demo_customer',
  session: 'demo_thread',
  requestId: randomUUID(), // Store once per message; reuse on retry.
  question: 'Pickup?', // Change this to a question covered by your FAQ.
}

const res = await fetch(${JSON.stringify(endpoint)}, {
  method: 'POST',
  redirect: 'error',
  signal: AbortSignal.timeout(35_000),
  headers: {
    authorization: 'Bearer ' + key,
    'content-type': 'application/json',
  },
  body: JSON.stringify(message),
})
if (!res.ok) throw new Error('Axon returned HTTP ' + res.status)
const { outcome, answer, citations } = await res.json()
console.log({ outcome, answer, citations }) // Test data only.`

const curlExample = (
  endpoint: string,
) => `# Set AXON_INTEGRATION_KEY in your shell without typing the key into history.
# Repeat this exact request to verify a replay. Change the UUID for a new message.
curl --silent --show-error --fail-with-body \\
  --max-time 35 \\
  ${JSON.stringify(endpoint)} \\
  -H "Authorization: Bearer $AXON_INTEGRATION_KEY" \\
  -H 'Content-Type: application/json' \\
  --data '{
    "customer": "demo_customer",
    "session": "demo_thread",
    "requestId": "ab84717a-0023-4570-9614-c9f255dc6ced",
    "question": "Pickup?"
  }'`

export function IntegrationGuide({ endpoint, botId }: { endpoint: string; botId: string }) {
  const [notice, setNotice] = useState('')
  async function copy(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text)
      setNotice(label + ' copied.')
    } catch {
      setNotice('Couldn’t copy automatically. Select the text and copy it manually.')
    }
  }

  return (
    <Panel title="Integration guide">
      <p className="text-muted-foreground mb-4 text-xs leading-5">
        Your customer uses your app. Your backend signs the Axon request and passes the answer or
        handoff back.
      </p>
      <ol className="divide-border divide-y">
        <li className="flex gap-3 pb-4">
          <KeyRound className="text-muted-foreground mt-0.5 size-4 shrink-0" aria-hidden />
          <div className="min-w-0">
            <h3 className="text-sm font-medium">1. Save your server key</h3>
            <p className="text-muted-foreground mt-1 text-xs leading-5">
              Issue it in Server key and save it as <code>AXON_INTEGRATION_KEY</code> in your
              backend’s secret manager. It’s shown once. Never use a public env variable, browser
              code, or a mobile bundle.
            </p>
          </div>
        </li>
        <li className="flex gap-3 py-4">
          <Code2 className="text-muted-foreground mt-0.5 size-4 shrink-0" aria-hidden />
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-medium">2. Send your first request</h3>
            <div className="border-border bg-background mt-2 flex flex-wrap items-center gap-2 rounded-md border p-2">
              <Badge variant="outline">POST</Badge>
              <code className="min-w-0 flex-1 break-all text-xs">{endpoint}</code>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => void copy(endpoint, 'Endpoint')}
              >
                <Copy /> Copy URL
              </Button>
            </div>
            <p className="text-muted-foreground my-2 text-xs leading-5">
              Use the sample with a question your published FAQ covers. Examples never contain your
              key.
            </p>
            <Tabs defaultValue="node">
              <TabsList aria-label="Request example language">
                <TabsTrigger value="node">Node.js</TabsTrigger>
                <TabsTrigger value="curl">cURL</TabsTrigger>
              </TabsList>
              {(
                [
                  ['node', 'Node.js example', nodeExample(endpoint)],
                  ['curl', 'cURL example', curlExample(endpoint)],
                ] as const
              ).map(([kind, label, code]) => (
                <TabsContent key={kind} value={kind} className="min-w-0">
                  <pre
                    aria-label={label}
                    tabIndex={0}
                    className="border-border bg-background max-h-52 max-w-full overflow-auto rounded-md border p-3 font-mono text-[11px] leading-5"
                  >
                    <code>{code}</code>
                  </pre>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="mt-1"
                    onClick={() => void copy(code, label)}
                  >
                    <Copy /> Copy example
                  </Button>
                </TabsContent>
              ))}
            </Tabs>
          </div>
        </li>
        <li className="flex gap-3 py-4">
          <Radio className="text-muted-foreground mt-0.5 size-4 shrink-0" aria-hidden />
          <div className="min-w-0">
            <h3 className="text-sm font-medium">3. Confirm your integration</h3>
            <p className="text-muted-foreground my-1 text-xs leading-5">
              A successful server request appears under Integration traffic. On{' '}
              <code>answered</code>, show the text and citation. On <code>handoff</code>, offer your
              own human support. Axon does not open a ticket for you.
            </p>
            <Button asChild size="sm" variant="outline" className="mt-2">
              <Link href={botPath(botId, 'usage')}>
                View usage <ArrowUpRight />
              </Link>
            </Button>
          </div>
        </li>
      </ol>
      <div role="status" aria-live="polite" className="text-muted-foreground min-h-4 text-xs">
        {notice}
      </div>
      <Accordion type="single" collapsible className="border-border border-t">
        <AccordionItem value="contract">
          <AccordionTrigger className="py-3 text-xs">Request fields and retries</AccordionTrigger>
          <AccordionContent className="text-muted-foreground space-y-2 text-xs leading-5">
            <p>
              <code>customer</code> and <code>session</code> are backend-owned IDs (1–80 letters,
              numbers, hyphens, or underscores). <code>question</code> is at most 500 characters.
              The JSON body limit is 4 KiB.
            </p>
            <p>
              Keep the original <code>requestId</code> (a UUID) and payload when retrying. A saved
              replay won’t count twice. Use a new UUID for a different message.
            </p>
          </AccordionContent>
        </AccordionItem>
        <AccordionItem value="troubleshoot">
          <AccordionTrigger className="py-3 text-xs">
            If the first call doesn’t work
          </AccordionTrigger>
          <AccordionContent className="text-muted-foreground space-y-2 text-xs leading-5">
            <p>
              <strong>401:</strong> Check the bot’s key and remove browser cookies, Origin, and
              workspace headers. A rotated or revoked key no longer works.
            </p>
            <p>
              <strong>400 or 413:</strong> Check or shorten the payload. <strong>409:</strong> Don’t
              reuse the UUID for different text. <strong>429:</strong> Wait as directed by
              Retry-After, then retry the same request.
            </p>
            <p>
              <strong>Handoff on HTTP 200:</strong> Axon couldn’t verify the answer. Check the
              pinned policy and try the question in Playground; route unsupported requests to a
              person.
            </p>
          </AccordionContent>
        </AccordionItem>
      </Accordion>
      <p className="text-muted-foreground mt-2 flex items-center gap-2 text-xs">
        <ShieldCheck className="text-muted-foreground size-3.5" aria-hidden /> Read-only: no
        refunds, order changes, or outbound messages.
      </p>
    </Panel>
  )
}
