'use client'
import { usePathname } from 'next/navigation'
import { FullScreenLoader } from '@/components/marketing/full-screen-loader'
import { WorkspaceBootstrap } from '@/components/portal/route-skeleton'

/** Workspace routes reserve the workspace layout. Public pages get the stitched loader. */
export default function Loading() {
  const path = usePathname()
  return ['/', '/login', '/signin', '/signup'].includes(path) ? (
    <FullScreenLoader />
  ) : (
    <WorkspaceBootstrap />
  )
}
