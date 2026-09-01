import { Suspense } from 'react'
import { Check, Circle } from 'lucide-react'
import { AppShell } from '@/components/layout/app-shell'
import { SystemStatus } from '@/components/system-status'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'

/**
 * Phase 0 dashboard.
 *
 * Deliberately NOT fake metrics. Autonomous resolution rate, QA agreement, and
 * credit burn are the tiles this page will carry (§9.1) — putting placeholder
 * numbers there now would make the build look further along than it is, and
 * someone always screenshots it. What it shows instead is what actually exists:
 * live infrastructure health and honest phase progress.
 */

const PHASES = [
  { id: 0, name: 'Foundation', status: 'in_progress' },
  { id: 1, name: 'Deterministic support core', status: 'todo' },
  { id: 2, name: 'Tenancy, RBAC, audit', status: 'todo' },
  { id: 3, name: 'MCP gateway', status: 'todo' },
  { id: 4, name: 'Dashboard + trace UI', status: 'todo' },
  { id: 5, name: 'Triage agent', status: 'todo' },
  { id: 6, name: 'Investigation agent', status: 'todo' },
  { id: 7, name: 'Knowledge agent', status: 'todo' },
  { id: 8, name: 'Resolution + policy + verification', status: 'todo' },
] as const

const FOUNDATION = [
  { label: 'Turborepo + pnpm workspace', done: true },
  { label: 'Postgres 16 + pgvector, Redis, MinIO, Jaeger, OpenFGA', done: true },
  { label: 'Error taxonomy → RFC 9457 problem+json', done: true },
  { label: 'PII redaction at the emitter', done: true },
  { label: 'OpenTelemetry + Prometheus + structured logs', done: true },
  { label: 'Three-provider LLM router with failover', done: true },
  { label: 'Prisma schema + deterministic seed fixtures', done: true },
  { label: 'Zod contracts → OpenAPI with CI drift gate', done: true },
] as const

export default function DashboardPage() {
  return (
    <AppShell>
      <div className="mx-auto max-w-5xl p-8">
        <header className="mb-8">
          <div className="flex items-center gap-2.5">
            <h1 className="text-[15px] font-semibold tracking-tight">Foundation</h1>
            <Badge variant="info">Phase 0</Badge>
          </div>
          <p className="text-muted-foreground mt-1.5 text-[13px]">
            Don&apos;t answer tickets. Resolve them.
          </p>
        </header>

        <div className="grid gap-3 lg:grid-cols-3">
          <Suspense fallback={<Skeleton className="h-[190px]" />}>
            <SystemStatus />
          </Suspense>

          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle>What is built</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-1.5 sm:grid-cols-2">
              {FOUNDATION.map((item) => (
                <div key={item.label} className="flex items-start gap-2 text-[13px] leading-5">
                  <Check className="mt-0.5 size-3.5 shrink-0 text-[var(--success)]" />
                  <span className="text-muted-foreground">{item.label}</span>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>

        <Card className="mt-3">
          <CardHeader>
            <CardTitle>Build phases</CardTitle>
          </CardHeader>
          <CardContent className="space-y-0.5">
            {PHASES.map((phase) => (
              <div
                key={phase.id}
                className="hover:bg-accent/40 flex h-8 items-center gap-3 rounded-md px-2 text-[13px] transition-colors duration-[120ms]"
              >
                <span className="text-muted-foreground tabular w-6 font-mono text-[11px]">
                  P{phase.id}
                </span>
                {phase.status === 'in_progress' ? (
                  <Circle className="text-primary size-3 fill-current" />
                ) : (
                  <Circle className="text-muted-foreground/40 size-3" />
                )}
                <span
                  className={
                    phase.status === 'in_progress' ? 'text-foreground' : 'text-muted-foreground'
                  }
                >
                  {phase.name}
                </span>
                {phase.status === 'in_progress' && (
                  <Badge variant="info" className="ml-auto">
                    in progress
                  </Badge>
                )}
              </div>
            ))}
          </CardContent>
        </Card>

        <p className="text-muted-foreground/70 mt-8 text-[11px]">
          Specification: <code className="font-mono">docs/axon.md</code> · Plan:{' '}
          <code className="font-mono">docs/phases.md</code> · Architecture:{' '}
          <code className="font-mono">docs/architecture.md</code>
        </p>
      </div>
    </AppShell>
  )
}
