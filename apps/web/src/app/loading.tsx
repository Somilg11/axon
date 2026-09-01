import { Skeleton } from '@/components/ui/skeleton'

/** Geometry matches the dashboard so the swap is invisible rather than jarring. */
export default function Loading() {
  return (
    <div className="p-8">
      <Skeleton className="h-5 w-40" />
      <Skeleton className="mt-2 h-4 w-72" />
      <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <Skeleton key={index} className="h-[86px] w-full" />
        ))}
      </div>
    </div>
  )
}
