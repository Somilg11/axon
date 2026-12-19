'use client'
import { usePathname } from 'next/navigation'
import { WorkspaceBootstrap } from '@/components/portal/route-skeleton'
import { Skeleton } from '@/components/ui/skeleton'

/** Public/auth pending content never borrows a workspace queue or decorative pixel loader. */
export default function Loading() {
  const path = usePathname()
  if (!['/', '/login', '/signin', '/signup'].includes(path)) return <WorkspaceBootstrap />
  return (
    <div
      role="status"
      aria-label="Loading page"
      className="flex min-h-dvh items-center justify-center p-6"
    >
      <div className="w-full max-w-md space-y-4">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-4 w-64 max-w-full" />
        <Skeleton className="h-12" />
        <Skeleton className="h-12" />
        <Skeleton className="h-10" />
      </div>
    </div>
  )
}
