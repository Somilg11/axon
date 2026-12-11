'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useState } from 'react'
import {
  Activity,
  BookOpen,
  Gauge,
  Inbox,
  Loader2,
  ArrowRight,
  Menu,
  MessagesSquare,
  ShieldCheck,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { useSession } from '@/components/portal/session'
import { Button } from '@/components/ui/button'
import { PixelWave } from '@/components/marketing/pixel-wave'
import { TrazoIcon } from '@/components/marketing/trazo-icon'
import styles from '@/components/portal/workspace.module.css'
import { Badge } from '@/components/ui/badge'
import { Choice } from '@/components/ui/choice'
import { Separator } from '@/components/ui/separator'
import { Alert, AlertDescription } from '@/components/ui/alert'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet'

const NAVIGATION = [
  { href: '/dashboard', label: 'Overview', icon: Gauge },
  { href: '/conversations', label: 'Conversations', icon: MessagesSquare },
  { href: '/runs', label: 'Run explorer', icon: Activity },
  { href: '/approvals', label: 'Approvals', icon: Inbox },
] as const

/** One navigation model on desktop and mobile. Radix Sheet manages focus, Escape, and scroll locking. */
export function AppShell({ children }: { children: React.ReactNode }) {
  const session = useSession()
  const pathname = usePathname()
  const [open, setOpen] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const [signOutError, setSignOutError] = useState('')
  async function signOut() {
    if (signingOut) return
    setSigningOut(true)
    setSignOutError('')
    try {
      await session.logout()
    } catch (error) {
      setSignOutError(
        error instanceof Error ? error.message : 'Could not sign out. Please try again.',
      )
      setSigningOut(false)
    }
  }
  function Navigation() {
    return (
      <div className="flex h-full flex-col p-3">
        <Link
          href="/dashboard"
          onClick={() => setOpen(false)}
          className="mb-8 flex items-center gap-2.5 px-2 py-3 text-base font-semibold tracking-tight"
        >
          <span className={styles.brand}>
            <TrazoIcon name="mark" size={23} color="#fff" />
          </span>
          axon
          <Badge variant="outline" className="ml-auto text-[9px]">
            WORKSPACE
          </Badge>
        </Link>
        <p className="text-muted-foreground mb-3 px-3 text-[10px] font-medium tracking-widest">
          OPERATIONS
        </p>
        <nav aria-label="Workspace navigation" className="space-y-1">
          {NAVIGATION.map((item) => (
            <Button
              key={item.href}
              asChild
              variant="ghost"
              className={cn(
                'h-10 w-full justify-start gap-3 px-3 text-[13px]',
                pathname.startsWith(item.href) && 'bg-accent text-foreground',
              )}
            >
              <Link
                href={item.href}
                onClick={() => setOpen(false)}
                aria-current={pathname.startsWith(item.href) ? 'page' : undefined}
              >
                <item.icon size={16} />
                {item.label}
              </Link>
            </Button>
          ))}
        </nav>
        <Separator className="my-5" />
        <div className="text-muted-foreground flex items-center gap-3 px-3 py-2 text-xs">
          <BookOpen size={15} />
          <span>Knowledge</span>
          <Badge variant="outline" className="ml-auto text-[9px]">
            NEXT
          </Badge>
        </div>
        <div className="mt-auto pt-8">
          <div className={styles.note}>
            <PixelWave className={styles.notePixels} variant="frame" />
            <div className="relative">
              <p className="flex items-center gap-2 text-xs font-medium">
                <ShieldCheck className="text-primary size-3.5" />
                You&apos;re in control
              </p>
              <p className="text-muted-foreground mt-2 text-[11px] leading-5">
                Shadow agents investigate and recommend. Your team decides what happens next.
              </p>
            </div>
          </div>
        </div>
      </div>
    )
  }
  return (
    <div className={`${styles.workspace} flex min-h-dvh`}>
      <a
        href="#workspace-main"
        className="bg-background fixed left-2 top-2 z-[100] -translate-y-20 rounded p-3 focus:translate-y-0"
      >
        Skip to content
      </a>
      <aside className="border-border sticky top-0 hidden h-dvh w-[230px] shrink-0 border-r bg-[#09070c] lg:block">
        <Navigation />
      </aside>
      <div className="min-w-0 flex-1">
        <header className="border-border bg-background/90 sticky top-0 z-30 flex h-16 items-center gap-2 border-b px-3 backdrop-blur sm:gap-4 sm:px-6">
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Open navigation"
                className="size-10 lg:hidden"
              >
                <Menu />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="w-[280px] p-0">
              <SheetHeader className="sr-only">
                <SheetTitle>Workspace navigation</SheetTitle>
                <SheetDescription>Navigate your support workspace.</SheetDescription>
              </SheetHeader>
              <Navigation />
            </SheetContent>
          </Sheet>
          <Choice
            label="Current workspace"
            value={session.workspaceId}
            onChange={session.selectWorkspace}
            options={session.workspaces.map((w) => ({ value: w.id, label: w.name }))}
            className="w-36 sm:w-44"
          />
          <Badge variant="outline" className="hidden sm:inline-flex">
            SHADOW MODE
          </Badge>
          <div className="ml-auto flex items-center gap-3">
            <Badge className="hidden border-0 bg-purple-400/15 px-2.5 py-1 text-[10px] font-medium tracking-wide text-purple-300 sm:inline-flex">
              {session.user.memberships[0]?.role.replaceAll('_', ' ')}
            </Badge>
            <Button
              className={styles.signOut}
              disabled={signingOut}
              aria-busy={signingOut}
              onClick={() => {
                void signOut()
              }}
            >
              <span>{signingOut ? 'Signing out…' : 'Sign out'}</span>
              {signingOut ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <ArrowRight className="size-3.5" />
              )}
            </Button>
          </div>
        </header>
        {signOutError && (
          <div className="px-4 pt-4">
            <Alert variant="destructive">
              <AlertDescription role="alert">{signOutError}</AlertDescription>
            </Alert>
          </div>
        )}
        <main id="workspace-main" className="relative min-w-0" key={session.workspaceId}>
          <PixelWave className={styles.ambient} />
          <div className="relative">{children}</div>
        </main>
      </div>
    </div>
  )
}
