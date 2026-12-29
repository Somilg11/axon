'use client'

import { useRouter } from 'next/navigation'
import type { InitialSession, SessionUser, SessionWorkspace } from '@/lib/session-server'
import { Button } from '@/components/ui/button'
import { DataError } from './states'
import { WorkspaceBootstrap } from './route-skeleton'
import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from 'react'

interface Session {
  workspaceId: string
  workspaceName: string
  workspaces: SessionWorkspace[]
  selectWorkspace(id: string): void
  user: SessionUser
  request<T>(path: string, init?: RequestInit): Promise<T>
  /** Last responses this tab saw, so returning to a page is instant. Never persisted. */
  responses: Map<string, unknown>
  logout(): Promise<void>
}
const Context = createContext<Session | null>(null)
export function useSession() {
  const session = useContext(Context)
  if (!session) throw new Error('Session provider is required.')
  return session
}

export function SessionProvider({
  initial,
  children,
}: {
  initial: InitialSession
  children: ReactNode
}) {
  const router = useRouter()
  const { user } = initial
  const workspaces = initial.workspaces ?? []
  // The saved workspace lives in this browser, so it is only known after mounting.
  const [selected, setSelected] = useState<string | null>(null)
  const [signedOut, setSignedOut] = useState(false)
  const [retrying, startRetry] = useTransition()
  const responses = useRef(new Map<string, unknown>()).current
  useLayoutEffect(() => {
    try {
      setSelected(localStorage.getItem('axon.workspace') ?? '')
    } catch {
      setSelected('')
    }
  }, [])
  const workspaceId = (workspaces.find((w) => w.id === selected) ?? workspaces[0])?.id ?? ''
  const request = useCallback(
    async <T,>(path: string, init?: RequestInit): Promise<T> => {
      // Any write may change what other pages show, so nothing older than it is reused.
      if (init?.method && init.method !== 'GET') responses.clear()
      const response = await fetch(`/api/axon${path}`, {
        ...init,
        headers: {
          'content-type': 'application/json',
          'x-axon-workspace': workspaceId,
          ...init?.headers,
        },
      })
      if (response.status === 401) {
        responses.clear()
        router.replace('/login')
        router.refresh()
        throw new Error('Your session expired. Please sign in again.')
      }
      if (!response.ok) {
        const body = (await response.json().catch(() => ({}))) as { detail?: string }
        throw new Error(body.detail ?? `Request failed (${response.status}).`)
      }
      return response.json() as Promise<T>
    },
    [workspaceId, router, responses],
  )
  if (signedOut || selected === null) return <WorkspaceBootstrap />
  if (!workspaceId)
    return (
      <main className="mx-auto max-w-lg p-6 pt-24">
        <DataError
          message={
            initial.workspaces
              ? 'No workspace grants available.'
              : 'Cannot load workspaces. Check your access or finish MFA.'
          }
          retry={() => startRetry(() => router.refresh())}
        />
        <Button
          variant="outline"
          disabled={retrying}
          onClick={() => {
            void fetch('/api/session', { method: 'DELETE' }).then(() => {
              router.replace('/login')
              router.refresh()
            })
          }}
        >
          Return to sign in
        </Button>
      </main>
    )
  return (
    <Context.Provider
      value={{
        user,
        workspaceId,
        workspaces,
        workspaceName: workspaces.find((w) => w.id === workspaceId)?.name ?? '',
        selectWorkspace: (id) => {
          setSelected(id)
          try {
            localStorage.setItem('axon.workspace', id)
          } catch {
            // The choice still applies to this visit.
          }
        },
        request,
        responses,
        logout: async () => {
          const response = await fetch('/api/session', { method: 'DELETE' })
          if (!response.ok) throw new Error('Could not sign out. Please try again.')
          responses.clear()
          setSignedOut(true)
          router.replace('/')
          router.refresh()
        },
      }}
    >
      {children}
    </Context.Provider>
  )
}
