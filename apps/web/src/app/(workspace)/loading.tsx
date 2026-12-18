import { ListSkeleton } from '@/components/portal/states'

/** Keep the authenticated shell visible while the requested content segment resolves. */
export default function Loading() {
  return (
    <div
      className="workspace-page"
      role="status"
      aria-label="Loading workspace view"
      aria-busy="true"
    >
      <ListSkeleton />
    </div>
  )
}
