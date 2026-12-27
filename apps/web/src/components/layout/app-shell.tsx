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
} from 'lucide-react'
import { AxonLogo } from '@/components/ui/axon-logo'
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
import { Glide } from '@/components/ui/glide'
import { TourLauncher } from '@/components/portal/workspace-tour'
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
  { href: '/dashboard', label: 'Overview', icon: LayoutDashboard },
  { href: '/bots', label: 'Bots', icon: Bot },
  { href: '/conversations', label: 'Conversations', icon: MessagesSquare },
  { href: '/runs', label: 'Run history', icon: Activity },
  { href: '/knowledge', label: 'Knowledge', icon: BookOpen },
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
        },
        {
          href: botPath(route.id, 'usage'),
          label: 'Usage',
          icon: Activity,
        },
        {
          href: botPath(route.id, 'playground'),
          label: 'Playground',
          icon: Bot,
        },
      ]
    : NAVIGATION

  return (
    <div className="flex h-full flex-col p-3">
      <Link href="/dashboard" onClick={onNavigate} className="mb-5 flex h-8 items-center px-2">
        <AxonLogo />
      </Link>
      <p className="text-muted-foreground mb-1.5 truncate px-2 text-[13px]">
        {route
          ? (current?.name ?? (bots.data || bots.error ? 'Bot unavailable' : 'Loading bot…'))
          : 'Workspace'}
      </p>
      <nav aria-label="Workspace navigation" className="relative isolate space-y-px">
        <Glide selector="[aria-current=page]" />
        {route && (
          <Button
            asChild
            variant="ghost"
            className="text-muted-foreground mb-1.5 h-7 w-full justify-start gap-2 px-2 text-xs"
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
              'text-muted-foreground h-[34px] w-full justify-start gap-2.5 px-2.5 text-sm hover:bg-transparent',
              pathname.startsWith(item.href) && 'text-foreground font-semibold',
            )}
          >
            <Link
              href={item.href}
              prefetch
              onClick={onNavigate}
              aria-current={pathname.startsWith(item.href) ? 'page' : undefined}
            >
              <item.icon />
              {item.label}
            </Link>
          </Button>
        ))}
      </nav>
      <p className="border-border text-muted-foreground mt-auto border-t px-2 pt-2.5 text-xs leading-[18px]">
        Bots quote your published policy. Anything else goes to your team.
      </p>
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
      <aside className="border-border bg-secondary sticky top-0 hidden h-dvh w-[220px] shrink-0 lg:block">
        <Navigation pathname={pathname} onNavigate={() => setOpen(false)} />
      </aside>
      <div className="min-w-0 flex-1">
        <header className="bg-background/90 sticky top-0 z-30 flex h-12 items-center gap-2 px-3 backdrop-blur sm:gap-3 sm:px-4">
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Open navigation"
                className="size-9 lg:hidden"
              >
                <Menu />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className={styles.workspace + ' w-[248px] p-0'}>
              <SheetHeader className="sr-only">
                <SheetTitle>Workspace navigation</SheetTitle>
                <SheetDescription>Navigate your support workspace.</SheetDescription>
              </SheetHeader>
              <Navigation pathname={pathname} onNavigate={() => setOpen(false)} />
            </SheetContent>
          </Sheet>
          <span
            aria-label="Current workspace"
            className="text-muted-foreground max-w-44 truncate text-[13px]"
          >
            {session.workspaceId === 'ws_0Y3K7D7K3DM15MW8TFBJRP4F08'
              ? 'Demo workspace'
              : session.workspaceName}
          </span>
          <Badge variant="outline" className="hidden sm:inline-flex">
            Shadow mode
          </Badge>
          <div className="ml-auto flex items-center gap-2 sm:gap-3">
            <TourLauncher />
            <Badge variant="outline" className="hidden capitalize sm:inline-flex">
              {session.user.memberships[0]?.role.replaceAll('_', ' ').toLowerCase()}
            </Badge>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" className="size-8" aria-label="Account menu">
                  <MoreHorizontal size={18} />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem asChild>
                  <Link href="/profile">
                    <UserRound className="text-muted-foreground" />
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
          {children}
        </main>
      </div>
    </div>
  )
}
