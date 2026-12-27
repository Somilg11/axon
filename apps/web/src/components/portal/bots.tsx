'use client'
import { BotAvatar } from '@/components/ui/bot-avatar'
import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowRight } from 'lucide-react'
import type { v1 } from '@axon/contracts'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog'
import { BotForm } from './bot-form'
import { PageHeading } from './page-heading'
import { useData } from './data'
import { DataError, BotCardsSkeleton } from './states'
import { botPath } from '@/lib/bot-routes'
import styles from './workspace.module.css'

export function Bots() {
  const router = useRouter()
  const bots = useData<{ data: v1.bots.Bot[] }>('/bots')
  const docs = useData<{ data: v1.knowledge.KnowledgeDocument[] }>('/knowledge')
  const [creating, setCreating] = useState(false)
  const policies =
    docs.data?.data.filter(
      (d) =>
        d.status === 'PUBLISHED' &&
        d.chunkCount &&
        d.metadata.productLine &&
        d.metadata.jurisdiction,
    ) ?? []
  if (bots.error || docs.error)
    return (
      <div className="workspace-page">
        <PageHeading
          title="Bots"
          description="Choose a bot to manage its integration, usage and Playground."
        />
        <div className="mt-4 min-h-[240px]">
          <DataError
            message={bots.error || docs.error || ''}
            retry={() => {
              bots.reload()
              docs.reload()
            }}
          />
        </div>
      </div>
    )
  if (!bots.data || !docs.data)
    return (
      <div className="workspace-page">
        <PageHeading
          title="Bots"
          description="Choose a bot to manage its integration, usage and Playground."
          action={<Button disabled>New bot</Button>}
        />
        <div className="mt-4">
          <BotCardsSkeleton />
        </div>
      </div>
    )
  return (
    <div className="workspace-page space-y-6" data-tour="bots-catalog">
      <PageHeading
        title="Bots"
        description="Choose a bot to manage its integration, usage and Playground."
        action={
          <Dialog open={creating} onOpenChange={setCreating}>
            <DialogTrigger asChild>
              <Button data-tour="bot-create" disabled={!policies.length}>
                New bot
              </Button>
            </DialogTrigger>
            <DialogContent className={styles.overlay}>
              <DialogHeader>
                <DialogTitle>Create a support bot</DialogTitle>
                <DialogDescription>Select the published FAQ this bot can use.</DialogDescription>
              </DialogHeader>
              <BotForm
                policies={policies}
                onSaved={(row) => {
                  setCreating(false)
                  router.push(botPath(row.id))
                }}
              />
            </DialogContent>
          </Dialog>
        }
      />
      {!policies.length && (
        <section
          data-tour="bot-empty"
          className="surface flex flex-wrap items-center justify-between gap-3 p-4"
        >
          <div>
            <h2 className="font-medium">Publish knowledge before creating a bot</h2>
            <p className="text-muted-foreground mt-1 text-xs">
              Add your FAQ, review the source and publish its first version.
            </p>
          </div>
          <Button asChild variant="outline">
            <Link href="/knowledge">Open knowledge</Link>
          </Button>
        </section>
      )}
      {!bots.data.data.length ? (
        <section data-tour="bot-empty" className="surface p-8 text-center">
          <h2 className="font-medium">Your first bot starts here</h2>
          <p className="text-muted-foreground mx-auto mt-2 max-w-sm text-xs leading-5">
            {policies.length
              ? 'Your published policy is ready. Choose New bot to configure it.'
              : 'Publish a policy first, then return here to create your bot.'}
          </p>
        </section>
      ) : (
        <div className="border-border border-t">
          {bots.data.data.map((bot) => {
            const policy = docs.data!.data.find((d) => d.id === bot.documentId)
            const effective =
              policy?.status === 'PUBLISHED' &&
              policy.effectiveFrom &&
              Date.parse(policy.effectiveFrom) <= Date.now() &&
              (!policy.effectiveTo || Date.parse(policy.effectiveTo) > Date.now())
            return (
              <Link
                key={bot.id}
                data-tour="bot-card"
                href={botPath(bot.id)}
                className="border-border hover:bg-secondary/60 group grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3.5 gap-y-1 border-b px-2 py-4 transition-colors md:grid-cols-[auto_minmax(0,2fr)_minmax(0,2fr)_minmax(0,1fr)_auto]"
                aria-label={'Open ' + bot.name}
              >
                <BotAvatar name={bot.name} size={36} />
                <h2 className="truncate text-[15px] font-semibold tracking-tight">{bot.name}</h2>
                <p className="min-w-0 max-md:col-span-2 max-md:col-start-2 max-md:row-start-2">
                  <span className="block truncate">
                    {policy?.title ?? 'Selected policy unavailable'}
                  </span>
                  <span
                    className={
                      effective
                        ? 'text-muted-foreground text-[13px]'
                        : 'text-(--danger-text) text-[13px]'
                    }
                  >
                    {effective ? 'Published policy' : 'Policy needs review'}
                  </span>
                </p>
                <span className="text-muted-foreground text-[13px] max-md:col-start-2">
                  {bot.prefix ? 'Key active' : bot.revoked ? 'Key revoked' : 'No key issued'}
                </span>
                <ArrowRight
                  size={16}
                  className="text-muted-foreground group-hover:text-foreground transition-transform group-hover:translate-x-1 motion-reduce:transform-none max-md:col-start-3 max-md:row-start-1"
                />
              </Link>
            )
          })}
        </div>
      )}
    </div>
  )
}
