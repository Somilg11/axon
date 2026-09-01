import { cn } from '@/lib/utils'

/**
 * Skeletons must match the SHAPE of what is loading. A generic grey box that
 * resolves into a different layout reads as a bug; matching geometry makes the
 * load feel instant even when it is not.
 */
export function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('bg-muted animate-pulse rounded-md', className)} {...props} />
}
