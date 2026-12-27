'use client'
import { StarBot } from '@/components/ui/star-bot'
import { botTone } from '@/lib/bot-tone'
import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowUpRight, BookOpen } from 'lucide-react'
import type { v1 } from '@axon/contracts'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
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
    <div className="workspace-page space-y-4" data-tour="bots-catalog">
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
          <StarBot size={104} mood="sleepy" className="mx-auto mb-4" />
          <h2 className="font-medium">Your first bot starts here</h2>
          <p className="text-muted-foreground mx-auto mt-2 max-w-sm text-sm leading-6">
            {policies.length
              ? 'Your published policy is ready. Choose New bot to configure it.'
              : 'Publish a policy first, then return here to create your bot.'}
          </p>
        </section>
      ) : (
        <div className="grid min-h-[240px] gap-4 sm:grid-cols-2 xl:grid-cols-3">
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
                className="surface group flex min-w-0 flex-col gap-4 p-5 transition-colors hover:border-violet-400/40 focus-visible:ring-2"
                aria-label={'Open ' + bot.name}
              >
                <div className="flex items-center justify-between">
                  <StarBot
                    size={64}
                    tone={botTone(bot.id)}
                    mood={effective ? undefined : 'sleepy'}
                    className="transition-transform group-hover:-rotate-6 motion-reduce:transform-none"
                  />
                  <ArrowUpRight
                    size={15}
                    className="text-muted-foreground group-hover:text-foreground"
                  />
                </div>
                <div>
                  <h2 className="break-words text-lg font-medium tracking-tight">{bot.name}</h2>
                  <p className="text-muted-foreground mt-2 flex items-center gap-1.5 text-xs">
                    <BookOpen size={12} />
                    <span className="truncate">
                      {policy?.title ?? 'Selected policy unavailable'}
                    </span>
                  </p>
                </div>
                <div className="mt-auto flex flex-wrap gap-2">
                  <Badge variant={effective ? 'success' : 'warning'}>
                    {effective ? 'Published policy' : 'Policy needs review'}
                  </Badge>
                  <Badge variant="outline">
                    {bot.prefix ? 'Key active' : bot.revoked ? 'Key revoked' : 'No key issued'}
                  </Badge>
                </div>
                <span className="text-muted-foreground text-xs">Open integration →</span>
              </Link>
            )
          })}
        </div>
      )}
    </div>
  )
}
