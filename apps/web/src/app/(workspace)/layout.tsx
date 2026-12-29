import { WorkspaceTour } from '@/components/portal/workspace-tour'
import { requireSession } from '@/lib/session-server'
import { AppShell } from '@/components/layout/app-shell'
import { SessionProvider } from '@/components/portal/session'

/** Protected pages are dynamic; credentials and tenant data never enter the shared Next.js cache. */
export default async function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  const initial = await requireSession()
  return (
    <SessionProvider initial={initial}>
      <WorkspaceTour>
        <AppShell>{children}</AppShell>
      </WorkspaceTour>
    </SessionProvider>
  )
}
