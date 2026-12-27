'use client'
import { useRef, useState } from 'react'
import { ArrowUp, Plus } from 'lucide-react'
import { StarBot } from '@/components/ui/star-bot'
import { Thinking } from '@/components/kit/thinking'
import { botTone } from '@/lib/bot-tone'
import type { v1 } from '@axon/contracts'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Textarea } from '@/components/ui/textarea'
import { useSession } from './session'
import { CitedAnswer } from '@/components/kit/cited-answer'

/** A new chat starts a fresh test session while persisted usage and earlier conversations remain intact. */
export function Playground({ bot }: { bot: v1.bots.Bot }) {
  const { request } = useSession()
  const [session, setSession] = useState(() => crypto.randomUUID())
  const [question, setQuestion] = useState('')
  const [thread, setThread] = useState<
    { question: string; result?: v1.bots.Result; requestId: string }[]
  >([])
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const bottom = useRef<HTMLDivElement>(null)
  const composing = useRef(false)
  const scroll = () =>
    requestAnimationFrame(() => bottom.current?.scrollIntoView({ block: 'nearest' }))
  async function send(retry = false) {
    if (pending) return
    const last = thread.at(-1)
    const turn = retry ? last : { question: question.trim(), requestId: crypto.randomUUID() }
    if (!turn?.question) return
    setPending(true)
    setError('')
    if (!retry) {
      setThread((old) => [...old, turn])
      setQuestion('')
    }
    scroll()
    try {
      const result = await request<v1.bots.Result>('/bots/' + bot.id + '/test', {
        method: 'POST',
        body: JSON.stringify({ question: turn.question, requestId: turn.requestId, session }),
      })
      setThread((old) =>
        old.map((row) => (row.requestId === turn.requestId ? { ...row, result } : row)),
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not reach the bot.')
    } finally {
      setPending(false)
      scroll()
    }
  }
  return (
    <section data-tour="playground" className="chat-pane">
      <header className="border-border flex items-center gap-2 border-b px-4 py-3">
        <StarBot size={30} tone={botTone(bot.id)} />
        <h2 className="font-medium">{bot.name}</h2>
        <Badge variant="outline">Test</Badge>
        <Button
          className="ml-auto"
          variant="ghost"
          disabled={pending}
          onClick={() => {
            setSession(crypto.randomUUID())
            setThread([])
            setQuestion('')
            setError('')
          }}
        >
          <Plus size={14} />
          New chat
        </Button>
      </header>
      <div
        className="chat-transcript"
        role="log"
        aria-label="Playground conversation"
        aria-live="polite"
      >
        {!thread.length && (
          <div className="my-auto space-y-3 py-10">
            <StarBot size={104} tone={botTone(bot.id)} className="mx-auto" />
            <h3 className="text-center text-base font-medium">Try your support bot</h3>
            <p className="text-muted-foreground mx-auto max-w-sm text-center">
              Ask about your published policy or check a synthetic order.
            </p>
            <div className="flex flex-wrap justify-center gap-2">
              {['How long does delivery take?', 'Where is my order ORD-2005?'].map((q) => (
                <Button key={q} variant="outline" size="sm" onClick={() => setQuestion(q)}>
                  {q}
                </Button>
              ))}
            </div>
          </div>
        )}
        {thread.map((turn) => (
          <div key={turn.requestId} className="space-y-3">
            <p className="bg-primary text-primary-foreground ml-auto max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-sm px-4 py-2 font-medium">
              {turn.question}
            </p>
            {turn.result && (
              <div className="mr-auto flex max-w-full items-start gap-2 sm:max-w-[92%]">
                <StarBot
                  size={34}
                  tone={botTone(bot.id)}
                  mood={turn.result.outcome === 'answered' ? 'happy' : 'wow'}
                  className="mt-1 max-sm:hidden"
                />
                <CitedAnswer result={turn.result} />
              </div>
            )}
          </div>
        ))}
        {pending && <Thinking label="Checking your evidence…" tone={botTone(bot.id)} />}
        {error && (
          <div role="alert" className="flex flex-wrap items-center gap-2 text-red-300">
            <span>{error}</span>
            <Button variant="outline" onClick={() => void send(true)}>
              Retry message
            </Button>
          </div>
        )}
        <div ref={bottom} />
      </div>
      <div className="border-border bg-card border-t p-3 sm:p-4">
        <form
          data-tour="chat-composer"
          className="border-input bg-background flex items-end gap-2 rounded-2xl border p-2 focus-within:border-violet-400"
          onSubmit={(e) => {
            e.preventDefault()
            void send()
          }}
        >
          <Textarea
            aria-label="Test question"
            placeholder="Message your bot…"
            rows={2}
            maxLength={500}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            onCompositionStart={() => {
              composing.current = true
            }}
            onCompositionEnd={() => {
              composing.current = false
            }}
            onKeyDown={(e) => {
              if (
                e.key === 'Enter' &&
                !e.shiftKey &&
                !composing.current &&
                !e.nativeEvent.isComposing
              ) {
                e.preventDefault()
                if (!error) void send()
              }
            }}
            className="max-h-32 min-h-12 resize-none border-0 bg-transparent px-2 py-1 text-sm shadow-none focus-visible:ring-0"
          />
          <Button
            type="submit"
            size="icon"
            aria-label="Send message"
            disabled={pending || !question.trim() || Boolean(error)}
          >
            <ArrowUp size={16} />
          </Button>
        </form>
        <p className="text-muted-foreground mt-2 text-center text-[11px]">
          Test traffic · No refunds or customer actions · Enter to send, Shift+Enter for a new line
        </p>
      </div>
    </section>
  )
}
