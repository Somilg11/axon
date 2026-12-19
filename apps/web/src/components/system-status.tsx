import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { api } from '@/lib/api'

/**
 * Live readiness of the API and its dependencies.
 *
 * Server component: the fetch happens on the server, so the browser never talks
 * to the API directly and no credential ever reaches the client bundle.
 *
 * The unreachable case renders a degraded card rather than throwing — an
 * operations console whose status panel takes the whole page down with it is
 * exactly backwards.
 */
export async function SystemStatus() {
  const result = await api.health()

  if (!result.ok) {
    return (
      <Card>
        <CardHeader className="flex-row items-center justify-between">
          <CardTitle>System status</CardTitle>
          <Badge variant="danger">unreachable</Badge>
        </CardHeader>
        <CardContent>
          <p className="text-muted-foreground text-[13px]">
            Could not reach the API at{' '}
            <code className="font-mono text-[11px]">
              {process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000'}
            </code>
            .
          </p>
          <p className="text-muted-foreground mt-2 text-[13px]">
            Start it with <code className="font-mono text-[11px]">pnpm dev</code>, after{' '}
            <code className="font-mono text-[11px]">pnpm infra:up</code>.
          </p>
          <p className="text-muted-foreground/70 mt-3 font-mono text-[11px]">{result.error}</p>
        </CardContent>
      </Card>
    )
  }

  const health = result.data
  const badge =
    health.status === 'ok' ? 'success' : health.status === 'degraded' ? 'warning' : 'danger'

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between">
        <CardTitle>System status</CardTitle>
        <Badge variant={badge}>{health.status}</Badge>
      </CardHeader>
      <CardContent className="space-y-1.5">
        {health.dependencies.map((dependency) => (
          <div
            key={dependency.name}
            className="flex items-center justify-between text-[13px] leading-6"
          >
            <span className="flex items-center gap-2">
              <span
                aria-hidden
                className="size-1.5 rounded-full"
                style={{
                  background: dependency.status === 'up' ? 'var(--success)' : 'var(--destructive)',
                }}
              />
              {dependency.name}
            </span>
            <span className="text-muted-foreground tabular font-mono text-[11px]">
              {dependency.latencyMs}ms
            </span>
          </div>
        ))}
        <div className="text-muted-foreground border-border mt-3 flex justify-between border-t pt-2.5 font-mono text-[11px]">
          <span>uptime</span>
          <span className="tabular">{health.uptimeSeconds}s</span>
        </div>
      </CardContent>
    </Card>
  )
}
