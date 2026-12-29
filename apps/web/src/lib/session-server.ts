import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { apiBase } from './api-config'

export interface SessionUser {
  userId: string
  memberships: Array<{ role: string; piiAccess: boolean }>
}
export interface SessionWorkspace {
  id: string
  name: string
}
export interface InitialSession {
  user: SessionUser
  /** Null when the list could not be read, for example before MFA is finished. */
  workspaces: SessionWorkspace[] | null
}

function read(path: string, token: string) {
  return fetch(`${apiBase()}/v1/${path}`, {
    headers: { authorization: `Bearer ${token}` },
    cache: 'no-store',
    signal: AbortSignal.timeout(8000),
  })
}

/** Validate the actual session, rather than trusting that a cookie exists. Never cache identity data. */
async function currentUser(token: string): Promise<SessionUser | null> {
  const response = await read('auth/me', token)
  if (response.status === 401 || response.status === 403) return null
  if (!response.ok) throw new Error('Session service is temporarily unavailable.')
  return (await response.json()) as SessionUser
}

async function currentWorkspaces(token: string): Promise<SessionWorkspace[] | null> {
  const response = await read('workspaces', token).catch(() => null)
  if (!response?.ok) return null
  const { data } = (await response.json()) as { data: SessionWorkspace[] }
  return data.map(({ id, name }) => ({ id, name }))
}

/** Reads who is signed in and what they can open together, so the browser needs no extra round trips. */
export async function requireSession(): Promise<InitialSession> {
  const token = (await cookies()).get('axon_session')?.value
  if (!token) redirect('/login')
  const [user, workspaces] = await Promise.all([currentUser(token), currentWorkspaces(token)])
  if (!user) redirect('/login')
  const { userId, memberships } = user
  return {
    user: {
      userId,
      memberships: memberships.map(({ role, piiAccess }) => ({ role, piiAccess })),
    },
    workspaces,
  }
}

export async function hasValidSession() {
  const token = (await cookies()).get('axon_session')?.value
  return token ? (await currentUser(token)) !== null : false
}

export async function redirectSignedIn({ tolerateOutage = false } = {}) {
  const session = hasValidSession()
  if (await (tolerateOutage ? session.catch(() => false) : session)) redirect('/dashboard')
}
