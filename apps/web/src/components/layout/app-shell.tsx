'use client'

import Link from 'next/link'
import type { v1 } from '@axon/contracts'
import { useData } from '@/components/portal/data'
import { botPath, parseBotPath } from '@/lib/bot-routes'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'
import {
  Bot,
  LayoutDashboard,
  KeyRound,
  ArrowLeft,
  Activity,
  BookOpen,
  Loader2,
  MoreHorizontal,
  LogOut,
  UserRound,
  Menu,
  MessagesSquare,
  ShieldCheck,
} from 'lucide-react'
import { AxonMark } from '@/components/ui/axon-mark'
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'
import { useSession } from '@/components/portal/session'
import { Button } from '@/components/ui/button'
import { TrazoIcon } from '@/components/marketing/trazo-icon'
import styles from '@/components/portal/workspace.module.css'
import { Badge } from '@/components/ui/badge'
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
  { href: '/dashboard', label: 'Overview', icon: LayoutDashboard, color: 'text-indigo-300' },
  { href: '/bots', label: 'Bots', icon: AxonMark, color: 'text-cyan-300' },
  { href: '/conversations', label: 'Conversations', icon: MessagesSquare, color: 'text-amber-300' },
  { href: '/runs', label: 'Run history', icon: Activity, color: 'text-teal-300' },
  { href: '/knowledge', label: 'Knowledge', icon: BookOpen, color: 'text-violet-300' },
] as const

function Navigation({ pathname, onNavigate }: { pathname: string; onNavigate: () => void }) {
  const route = parseBotPath(pathname)
  const bots = useData<{ data: v1.bots.Bot[] }>(route ? '/bots' : null)
  useEffect(() => {
    if (!route) return
    const reload = () => bots.reload()
    window.addEventListener('axon:bot-updated', reload)
    return () => window.removeEventListener('axon:bot-updated', reload)
  }, [route?.id, bots.reload])
  const current = route ? bots.data?.data.find((bot) => bot.id === route.id) : undefined
  const items = route
    ? [
        {
          href: botPath(route.id, 'integration'),
          label: 'Integration',
          icon: KeyRound,
          color: 'text-cyan-300',
        },
        {
          href: botPath(route.id, 'usage'),
          label: 'Usage',
          icon: Activity,
          color: 'text-teal-300',
        },
        {
          href: botPath(route.id, 'playground'),
          label: 'Playground',
          icon: Bot,
          color: 'text-violet-300',
        },
      ]
    : NAVIGATION

  return (
    <div className="flex h-full flex-col p-3">
      <Link
        href="/conversations"
        onClick={onNavigate}
        className="mb-4 flex items-center gap-2.5 px-2 py-2 text-sm font-semibold tracking-tight"
      >
        <span className={styles.brand}>
          <TrazoIcon name="mark" size={23} color="#fff" />
        </span>
        axon
        <Badge variant="outline" className="ml-auto text-[9px]">
          WORKSPACE
        </Badge>
      </Link>
      <p className="text-muted-foreground mb-3 truncate px-3 text-[10px] font-medium tracking-widest">
        {route
          ? (current?.name ?? (bots.data || bots.error ? 'Bot unavailable' : 'Loading bot…'))
          : 'WORKSPACE'}
      </p>
      <nav aria-label="Workspace navigation" className="space-y-1">
        {route && (
          <Button
            asChild
            variant="ghost"
            className="text-muted-foreground mb-3 h-8 w-full justify-start gap-2 px-2 text-xs"
          >
            <Link href="/dashboard" onClick={onNavigate}>
              <ArrowLeft size={14} />
              Back to dashboard
            </Link>
          </Button>
        )}
        {items.map((item) => (
          <Button
            key={item.href}
            asChild
            variant="ghost"
            className={cn(
              'h-8 w-full justify-start gap-2 px-2 text-[13px]',
              pathname.startsWith(item.href) && 'bg-accent text-foreground',
            )}
          >
            <Link
              href={item.href}
              onClick={onNavigate}
              aria-current={pathname.startsWith(item.href) ? 'page' : undefined}
            >
              <item.icon size={15} className={item.color} />
              {item.label}
            </Link>
          </Button>
        ))}
      </nav>
      <div className="mt-auto pt-8">
        <div className={styles.note}>
          <div className="relative">
            <p className="flex items-center gap-2 text-xs font-medium">
              <ShieldCheck className="size-3.5 text-teal-300" />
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
  return (
    <div className={`${styles.workspace} flex min-h-dvh`}>
      <a
        href="#workspace-main"
        className="bg-background fixed left-2 top-2 z-[100] -translate-y-20 rounded p-3 focus:translate-y-0"
      >
        Skip to content
      </a>
      <aside className="border-border sticky top-0 hidden h-dvh w-[208px] shrink-0 border-r bg-[#0c0c0e] lg:block">
        <Navigation pathname={pathname} onNavigate={() => setOpen(false)} />
      </aside>
      <div className="min-w-0 flex-1">
        <header className="border-border bg-background/90 sticky top-0 z-30 flex h-12 items-center gap-2 border-b px-3 backdrop-blur sm:gap-3 sm:px-4">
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
            <SheetContent side="left" className={styles.workspace + ' w-[280px] p-0'}>
              <SheetHeader className="sr-only">
                <SheetTitle>Workspace navigation</SheetTitle>
                <SheetDescription>Navigate your support workspace.</SheetDescription>
              </SheetHeader>
              <Navigation pathname={pathname} onNavigate={() => setOpen(false)} />
            </SheetContent>
          </Sheet>
          <span
            aria-label="Current workspace"
            className="text-muted-foreground max-w-44 truncate text-xs"
          >
            {session.workspaceId === 'ws_0Y3K7D7K3DM15MW8TFBJRP4F08'
              ? 'Demo workspace'
              : session.workspaceName}
          </span>
          <Badge variant="outline" className="hidden sm:inline-flex">
            SHADOW MODE
          </Badge>
          <div className="ml-auto flex items-center gap-3">
            <Badge className="hidden border-0 bg-purple-400/15 px-2.5 py-1 text-[10px] font-medium tracking-wide text-purple-300 sm:inline-flex">
              {session.user.memberships[0]?.role.replaceAll('_', ' ')}
            </Badge>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" className="size-10" aria-label="Account menu">
                  <MoreHorizontal size={18} />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem asChild>
                  <Link href="/profile">
                    <UserRound className="text-violet-300" />
                    Profile
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  disabled={signingOut}
                  onSelect={(event) => {
                    event.preventDefault()
                    void signOut()
                  }}
                >
                  {signingOut ? (
                    <Loader2 className="animate-spin" />
                  ) : (
                    <LogOut className="text-muted-foreground" />
                  )}
                  {signingOut ? 'Signing out…' : 'Sign out'}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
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
          <div className={styles.content}>{children}</div>
        </main>
      </div>
    </div>
  )
}
