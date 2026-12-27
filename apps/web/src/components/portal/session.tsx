'use client'

import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { DataError } from './states'
import { ListSkeleton } from './states'
import { WorkspaceBootstrap } from './route-skeleton'
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'

type Workspace = { id: string; name: string }
interface User {
  userId: string
  memberships: Array<{ role: string; piiAccess: boolean }>
  mfaVerified: boolean
}
interface Session {
  workspaceId: string
  workspaceName: string
  workspaces: Workspace[]
  selectWorkspace(id: string): void
  user: User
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

export function SessionProvider({ children }: { children: ReactNode }) {
  const router = useRouter()
  const [user, setUser] = useState<User | null>(null)
  const [workspaces, setWorkspaces] = useState<Workspace[]>([])
  const [workspaceId, setWorkspace] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const responses = useRef(new Map<string, unknown>()).current
  const load = useCallback(async () => {
    setError('')
    try {
      const me = await fetch('/api/axon/auth/me')
      if (me.status === 401) {
        router.replace('/login')
        setUser(null)
        return
      }
      if (!me.ok) throw new Error('Could not load your session. Please try again.')
      const who = (await me.json()) as User
      setUser(who)
      const response = await fetch('/api/axon/workspaces')
      if (!response.ok) {
        setError('Cannot load workspaces. Check your access or finish MFA.')
        return
      }
      const { data } = (await response.json()) as { data: Workspace[] }
      setWorkspaces(data)
      const saved = localStorage.getItem('axon.workspace')
      setWorkspace(data.find((w) => w.id === saved)?.id ?? data[0]?.id ?? '')
    } catch {
      setError('The workspace service is unavailable. Try again in a moment.')
    } finally {
      setLoading(false)
    }
  }, [router])
  useEffect(() => {
    void load()
  }, [load])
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
  if (loading) return <WorkspaceBootstrap />
  if (!user && !error)
    return (
      <div className="p-4">
        <ListSkeleton />
      </div>
    )
  if (error || !workspaceId || !user)
    return (
      <main className="mx-auto max-w-lg p-6 pt-24">
        <DataError
          message={error || 'No workspace grants available.'}
          retry={() => {
            void load()
          }}
        />
        <Button
          variant="outline"
          onClick={() => {
            void fetch('/api/session', { method: 'DELETE' }).then(() => router.replace('/login'))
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
          localStorage.setItem('axon.workspace', id)
          setWorkspace(id)
        },
        request,
        responses,
        logout: async () => {
          const response = await fetch('/api/session', { method: 'DELETE' })
          if (!response.ok) throw new Error('Could not sign out. Please try again.')
          responses.clear()
          setUser(null)
          setWorkspace('')
          router.replace('/')
          router.refresh()
        },
      }}
    >
      {children}
    </Context.Provider>
  )
}
