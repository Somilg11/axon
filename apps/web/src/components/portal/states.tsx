'use client'

import { AlertCircle, RefreshCw } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Panel } from '@axon/ui'
import { Skeleton } from '@/components/ui/skeleton'

export function DataError({ message, retry }: { message: string; retry?: () => void }) {
  return (
    <Alert variant="destructive" className="mb-4">
      <AlertCircle />
      <AlertTitle>Couldn&apos;t load this view</AlertTitle>
      <AlertDescription>
        <p>{message}</p>
        {retry && (
          <Button variant="outline" size="sm" onClick={retry} className="mt-3">
            <RefreshCw />
            Try again
          </Button>
        )}
      </AlertDescription>
    </Alert>
  )
}

export function DashboardSkeleton() {
  return (
    <div role="status" aria-label="Loading dashboard" className="space-y-4">
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-[104px]" />
        ))}
      </div>
      <Skeleton className="h-[78px]" />
      <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(260px,1fr)]">
        <Skeleton className="h-[350px]" />
        <Skeleton className="h-[350px]" />
      </div>
      <Skeleton className="h-[162px]" />
      <Skeleton className="h-64" />
    </div>
  )
}

export function ListSkeleton({ rows = 6, rowHeight = 68 }: { rows?: number; rowHeight?: number }) {
  return (
    <div
      className="space-y-0 p-0"
      style={{ minHeight: rows * rowHeight }}
      role="status"
      aria-label="Loading view"
    >
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton
          key={i}
          className="border-border bg-muted/40 w-full rounded-none border-b"
          style={{ height: rowHeight }}
        />
      ))}
    </div>
  )
}

export function UsageSkeleton() {
  return (
    <div role="status" aria-label="Loading bot usage" className="space-y-4">
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-[104px]" />
        ))}
      </div>
      <Panel title="Daily outcomes">
        <Skeleton className="mb-3 h-[68px] sm:h-10" />
        <Skeleton className="h-[224px]" />
        <Skeleton className="mt-3 h-4 w-36" />
      </Panel>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Traffic and reliability">
          <Skeleton className="h-[170px]" />
        </Panel>
        <Panel title="Provider usage">
          <Skeleton className="h-[170px]" />
        </Panel>
      </div>
      <Skeleton className="h-10" />
      <Skeleton className="h-[66px]" />
    </div>
  )
}
export function IdentitySkeleton() {
  return (
    <section
      role="status"
      aria-label="Loading identity"
      className="flex h-[132px] flex-col items-center justify-center gap-1.5 py-2"
    >
      <Skeleton className="mb-1.5 size-11 rounded-lg" />
      <Skeleton className="h-5 w-36" />
      <Skeleton className="h-4 w-44" />
      <Skeleton className="mt-1 h-5 w-24" />
    </section>
  )
}
export function ProfileStatsSkeleton() {
  return (
    <div role="status" aria-label="Loading workspace activity" className="space-y-3">
      <div className="surface divide-border grid divide-y sm:grid-cols-4 sm:divide-x sm:divide-y-0">
        {Array.from({ length: 4 }, (_, i) => (
          <div className="px-3.5 py-2.5" key={i}>
            <Skeleton className="h-4 w-28" />
            <Skeleton className="mt-1 h-6 w-12" />
          </div>
        ))}
      </div>
      <Skeleton className="h-[316px]" />
    </div>
  )
}
export function BotCardsSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading bots"
      className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3"
    >
      {Array.from({ length: 3 }, (_, i) => (
        <Skeleton key={i} className="h-[92px]" />
      ))}
    </div>
  )
}
