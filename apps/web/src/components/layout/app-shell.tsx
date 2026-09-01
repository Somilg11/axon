import Link from 'next/link'
import {
  Activity,
  BookOpen,
  Boxes,
  CircleDot,
  Gauge,
  Inbox,
  MessagesSquare,
  Settings,
  ShieldCheck,
} from 'lucide-react'
import { cn } from '@/lib/utils'

/**
 * Application shell.
 *
 * Linear's information architecture in miniature: a narrow, quiet sidebar that
 * never competes with content, a thin top bar for context, and a dense main
 * column. Navigation items are 28px tall with 13px labels — the density is the
 * point for an operator working a queue all day.
 *
 * Routes are declared here but not yet implemented; each is annotated with the
 * phase that fills it in, so the shell doubles as a build tracker.
 */
/**
 * Only implemented destinations carry an `href`. `typedRoutes` will not compile
 * a link to a route that does not exist, so the absence of the property IS the
 * "not built yet" state — one source of truth instead of a boolean that can
 * disagree with reality.
 */
const NAVIGATION = [
  { href: '/', label: 'Dashboard', icon: Gauge, phase: 0 },
  { label: 'Conversations', icon: MessagesSquare, phase: 4 },
  { label: 'Approvals', icon: Inbox, phase: 8 },
  { label: 'Runs', icon: Activity, phase: 4 },
  { label: 'Knowledge', icon: BookOpen, phase: 7 },
  { label: 'Tool registry', icon: Boxes, phase: 3 },
  { label: 'Policies', icon: ShieldCheck, phase: 8 },
  { label: 'Settings', icon: Settings, phase: 2 },
] as const

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh">
      <aside className="border-border bg-card/40 hidden w-[220px] shrink-0 flex-col border-r md:flex">
        <div className="flex h-12 items-center gap-2 px-4">
          <div className="bg-primary flex size-5 items-center justify-center rounded">
            <CircleDot className="text-primary-foreground size-3" />
          </div>
          <span className="text-[13px] font-semibold tracking-tight">AXON</span>
          <span className="text-muted-foreground ml-auto font-mono text-[10px]">v0.0.0</span>
        </div>

        <nav className="flex flex-col gap-0.5 px-2 py-2">
          {NAVIGATION.map((item) => {
            const Icon = item.icon
            const content = (
              <>
                <Icon className="size-3.5" />
                {item.label}
                {!('href' in item) && (
                  <span className="text-muted-foreground/50 ml-auto font-mono text-[10px]">
                    P{item.phase}
                  </span>
                )}
              </>
            )
            const className = cn(
              'flex h-7 items-center gap-2 rounded-md px-2 text-[13px] transition-colors duration-[120ms]',
              'href' in item
                ? 'text-foreground hover:bg-accent'
                : 'text-muted-foreground/60 cursor-default',
            )

            // A route that is not built renders as plain text, never a disabled
            // anchor — a link that goes nowhere is worse for a screen reader
            // than no link at all.
            return 'href' in item ? (
              <Link key={item.label} href={item.href} className={className}>
                {content}
              </Link>
            ) : (
              <span key={item.label} className={className} aria-disabled>
                {content}
              </span>
            )
          })}
        </nav>

        <div className="mt-auto p-3">
          <div className="border-border text-muted-foreground rounded-md border border-dashed p-2.5 text-[11px] leading-relaxed">
            Phase 0 — foundation. Navigation is stubbed; each item shows the phase that implements
            it.
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="border-border bg-background/80 sticky top-0 z-10 flex h-12 items-center gap-3 border-b px-6 backdrop-blur">
          <span className="text-[13px] font-medium">Acme Commerce</span>
          <span className="text-muted-foreground text-[13px]">/</span>
          <span className="text-muted-foreground text-[13px]">production</span>
        </header>
        <main className="min-w-0 flex-1">{children}</main>
      </div>
    </div>
  )
}
