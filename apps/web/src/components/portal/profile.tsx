'use client'
import type { v1 } from '@axon/contracts'
import { Panel } from '@axon/ui'
import { useData } from './data'
import { useSession } from './session'
import { DataError, IdentitySkeleton, ProfileStatsSkeleton } from './states'
import { UsageCalendar } from './usage-calendar'
import { profileInitials } from '@/lib/usage-calendar'
import { Badge } from '@/components/ui/badge'

export function Profile() {
  const { workspaceName, workspaceId } = useSession()
  const identity = useData<v1.auth.Profile>('/auth/profile')
  const activity = useData<v1.bots.Activity>('/bots/activity?days=365')
  const rows = activity.data?.daily
  const stats = rows
    ? ([
        ['Accepted messages', rows.reduce((n, row) => n + row.messages, 0)],
        ['Answered', rows.reduce((n, row) => n + row.answered, 0)],
        ['Handed off', rows.reduce((n, row) => n + row.handoffs, 0)],
        ['Days with activity', rows.filter((row) => row.messages > 0).length],
      ] as const)
    : null
  return (
    <div className="workspace-page mx-auto w-full max-w-[1100px] space-y-6">
      <header>
        <h1 className="text-base font-medium">Profile</h1>
        <p className="text-muted-foreground mt-1 text-xs">
          Your account and the current workspace’s activity.
        </p>
      </header>
      {identity.error ? (
        <DataError message={identity.error} retry={identity.reload} />
      ) : !identity.data ? (
        <IdentitySkeleton />
      ) : (
        <section className="flex min-h-[216px] flex-col items-center gap-2 py-4 text-center">
          <div
            aria-hidden="true"
            className="border-primary/30 bg-primary/10 text-primary mb-2 grid size-20 place-items-center rounded-full border text-2xl font-medium"
          >
            {profileInitials(identity.data.name || identity.data.email)}
          </div>
          <h2 className="max-w-full break-words text-xl font-medium">
            {identity.data.name || identity.data.email}
          </h2>
          {identity.data.name && (
            <p className="text-muted-foreground max-w-full break-all text-sm">
              {identity.data.email}
            </p>
          )}
          <Badge variant="outline" className="mt-1">
            Private account
          </Badge>
        </section>
      )}
      <section aria-label="Workspace activity statistics" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-medium">Workspace activity</h2>
          <span className="text-muted-foreground text-xs">
            {workspaceId === 'ws_0Y3K7D7K3DM15MW8TFBJRP4F08' ? 'Demo workspace' : workspaceName} ·
            Past 365 UTC days
          </span>
        </div>
        <p className="text-muted-foreground text-xs leading-5">
          These are workspace bot counts, not your personal contributions. Accepted messages include
          test traffic. Rate-limited requests are excluded.
        </p>
        {activity.error ? (
          <DataError message={activity.error} retry={activity.reload} />
        ) : !rows || !stats ? (
          <ProfileStatsSkeleton />
        ) : (
          <>
            <dl className="surface divide-border grid divide-y sm:grid-cols-4 sm:divide-x sm:divide-y-0">
              {stats.map(([label, value]) => (
                <div className="px-5 py-4" key={label}>
                  <dt className="text-muted-foreground text-xs">{label}</dt>
                  <dd className="mt-2 text-xl font-medium tabular-nums">
                    {value.toLocaleString()}
                  </dd>
                </div>
              ))}
            </dl>
            <Panel title="Daily usage">
              <UsageCalendar rows={rows} />
            </Panel>
          </>
        )}
      </section>
    </div>
  )
}
