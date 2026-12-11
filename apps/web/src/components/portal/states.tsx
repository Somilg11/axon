'use client'

import { AlertCircle, RefreshCw } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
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
    <div className="p-4 sm:p-8" role="status" aria-label="Loading dashboard">
      <Skeleton className="h-7 w-56" />
      <Skeleton className="mt-3 h-4 w-64 max-w-full" />
      <div className="mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-32" />
        ))}
      </div>
      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <Skeleton className="h-60" />
        <Skeleton className="h-60" />
      </div>
      <span className="sr-only">Loading dashboard</span>
    </div>
  )
}

export function ListSkeleton() {
  return (
    <div className="space-y-3 p-4" role="status" aria-label="Loading conversations">
      {Array.from({ length: 6 }, (_, i) => (
        <Skeleton key={i} className="h-16 w-full" />
      ))}
    </div>
  )
}
