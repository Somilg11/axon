'use client'
import { usePathname } from 'next/navigation'
import { Skeleton } from '@/components/ui/skeleton'
import { Button } from '@/components/ui/button'
import styles from './workspace.module.css'
import { PageHeading } from './page-heading'
import {
  DashboardSkeleton,
  BotCardsSkeleton,
  IdentitySkeleton,
  ProfileStatsSkeleton,
  ListSkeleton,
  UsageSkeleton,
} from './states'

/** Segment fallbacks reserve the requested pane; authenticated chrome belongs to the persistent layout. */
export function BotSectionSkeleton() {
  const path = usePathname()
  if (path.endsWith('/usage'))
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-48" />
        <UsageSkeleton />
      </div>
    )
  if (path.endsWith('/playground'))
    return (
      <div className="chat-pane" role="status" aria-label="Loading Playground">
        <Skeleton className="h-14 rounded-none border-b" />
        <div className="flex flex-1 items-center justify-center">
          <Skeleton className="h-20 w-64 max-w-[80%]" />
        </div>
        <Skeleton className="m-4 h-16" />
      </div>
    )
  return (
    <div className="space-y-4" role="status" aria-label="Loading Integration">
      <Skeleton className="h-20" />
      <div className="grid gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(260px,2fr)]">
        <Skeleton className="h-[400px]" />
        <Skeleton className="h-[300px]" />
      </div>
    </div>
  )
}
export function BotPageSkeleton() {
  return (
    <div className="workspace-page space-y-4" role="status" aria-label="Loading selected bot">
      <header className="flex justify-between gap-3">
        <div>
          <Skeleton className="h-6 w-52" />
          <Skeleton className="mt-1 h-5 w-64 max-w-full" />
        </div>
        <Button disabled variant="outline">
          Configure
        </Button>
      </header>
      <Skeleton className="h-4 w-64 max-w-full" />
      <BotSectionSkeleton />
    </div>
  )
}
export function RouteSkeleton() {
  const path = usePathname()
  if (/^\/bots\/[^/]+/.test(path)) return <BotPageSkeleton />
  const heading =
    path === '/dashboard'
      ? ['Overview', 'Support bot activity in this workspace.']
      : path === '/bots'
        ? ['Bots', 'Choose a bot to manage its integration, usage and Playground.']
        : path === '/profile'
          ? ['Profile', 'Your account and the current workspace’s activity.']
          : path === '/knowledge'
            ? ['Knowledge', 'Publish the support policies your bots can quote.']
            : path.startsWith('/conversations')
              ? ['Conversations', 'Customer issues and the evidence behind them.']
              : ['Run history', 'Every recommendation has a permanent trace.']
  return (
    <div className="workspace-page space-y-4" role="status" aria-label="Loading workspace view">
      <PageHeading title={heading[0]!} description={heading[1]!} />
      {path === '/dashboard' ? (
        <>
          <Skeleton className="h-8 w-44" />
          <DashboardSkeleton />
        </>
      ) : path === '/bots' ? (
        <BotCardsSkeleton />
      ) : path === '/profile' ? (
        <>
          <IdentitySkeleton />
          <ProfileStatsSkeleton />
        </>
      ) : (
        <>
          <Skeleton className="h-10 w-56 max-w-full" />
          <div className="surface p-4">
            <ListSkeleton />
          </div>
        </>
      )}
    </div>
  )
}
/** Initial session loading keeps the same 208px desktop column and 48px header geometry. */
export function WorkspaceBootstrap() {
  return (
    <div
      className={styles.workspace + ' flex min-h-dvh'}
      role="status"
      aria-label="Loading workspace"
    >
      <div className="bg-card sticky top-0 hidden h-dvh w-[208px] shrink-0 border-r p-4 lg:block">
        <Skeleton className="mb-8 h-8 w-28" />
        {Array.from({ length: 5 }, (_, i) => (
          <Skeleton className="mb-2 h-8" key={i} />
        ))}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex h-12 items-center justify-between border-b px-4">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="size-8" />
        </div>
        <RouteSkeleton />
      </div>
    </div>
  )
}
