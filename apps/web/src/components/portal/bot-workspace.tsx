'use client'
import { createContext, useContext, useState, useRef, useEffect, type ReactNode } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import type { v1 } from '@axon/contracts'
import { Button } from '@/components/ui/button'
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from '@/components/ui/sheet'
import { PageHeading } from './page-heading'
import { BotForm } from './bot-form'
import { useData } from './data'
import { DataError } from './states'
import { BotPageSkeleton } from './route-skeleton'
import { parseBotPath } from '@/lib/bot-routes'
import styles from './workspace.module.css'

const Context = createContext<{
  bot: v1.bots.Bot
  refresh: () => void
  secretEpoch: number
} | null>(null)
export function useBot() {
  const context = useContext(Context)
  if (!context) throw new Error('Bot workspace required.')
  return context
}
/** A route resolves only its requested, authorized bot. There is no fallback to the first catalog entry. */
export function BotWorkspace({ id, children }: { id: string; children: ReactNode }) {
  const pathname = usePathname()
  const bots = useData<{ data: v1.bots.Bot[] }>('/bots')
  const docs = useData<{ data: v1.knowledge.KnowledgeDocument[] }>('/knowledge')
  const [open, setOpen] = useState(false)
  const [secretEpoch, clearSecrets] = useState(0)
  const trigger = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    setOpen(false)
    clearSecrets((n) => n + 1)
  }, [pathname])
  const bot = bots.data?.data.find((row) => row.id === id)
  if (bots.error || docs.error)
    return (
      <div className="workspace-page">
        <DataError
          message={bots.error || docs.error || ''}
          retry={() => {
            bots.reload()
            docs.reload()
          }}
        />
      </div>
    )
  if (!bots.data || !docs.data) return <BotPageSkeleton />
  if (!bot)
    return (
      <div className="workspace-page space-y-3">
        <h1 className="text-base font-medium">Bot unavailable</h1>
        <p className="text-muted-foreground text-sm">
          This bot does not exist or is unavailable in the current workspace.
        </p>
        <Button asChild variant="outline">
          <Link href="/bots">Back to bots</Link>
        </Button>
      </div>
    )
  const section = parseBotPath(pathname)?.section ?? 'integration'
  const policy = docs.data.data.find((row) => row.id === bot.documentId)
  return (
    <Context.Provider value={{ bot, refresh: bots.reload, secretEpoch }}>
      <div className="workspace-page space-y-4" key={id}>
        <PageHeading
          title={bot.name + ' / ' + (section[0]!.toUpperCase() + section.slice(1))}
          description={
            section === 'integration'
              ? 'Connect your backend using a protected server key.'
              : section === 'usage'
                ? 'Saved outcomes, test traffic and model usage for this bot.'
                : 'Test this bot against its saved policy. No customer action is executed.'
          }
          action={
            <Button
              ref={trigger}
              variant="outline"
              onClick={() => {
                clearSecrets((n) => n + 1)
                setOpen(true)
              }}
            >
              Configure
            </Button>
          }
        />
        <p className="text-muted-foreground flex flex-wrap gap-x-4 gap-y-1 text-xs">
          <span>Policy · {policy?.title ?? 'Unavailable'}</span>
          <Link href="/knowledge" className="underline">
            Manage knowledge
          </Link>
        </p>
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetContent
            onCloseAutoFocus={(e) => {
              e.preventDefault()
              trigger.current?.focus()
            }}
            className={styles.overlay + ' w-full overflow-y-auto p-5 sm:max-w-lg'}
          >
            <SheetHeader className="p-0">
              <SheetTitle>Configure {bot.name}</SheetTitle>
              <SheetDescription>
                Changes apply to future requests. Existing conversations keep their saved results.
              </SheetDescription>
            </SheetHeader>
            <BotForm
              key={bot.id}
              bot={bot}
              policies={docs.data.data.filter(
                (d) =>
                  d.status === 'PUBLISHED' &&
                  d.chunkCount &&
                  d.metadata.productLine &&
                  d.metadata.jurisdiction,
              )}
              onSaved={() => {
                window.dispatchEvent(new Event('axon:bot-updated'))
                bots.reload()
                setOpen(false)
              }}
            />
          </SheetContent>
        </Sheet>
        {children}
      </div>
    </Context.Provider>
  )
}
