import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'

/** Validate the actual session, rather than trusting that a cookie exists. Never cache identity data. */
export async function hasValidSession() {
  const token = (await cookies()).get('axon_session')?.value
  if (!token) return false
  const response = await fetch(
    `${process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000'}/v1/auth/me`,
    {
      headers: { authorization: `Bearer ${token}` },
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    },
  )
  if (response.status === 401 || response.status === 403) return false
  if (!response.ok) throw new Error('Session service is temporarily unavailable.')
  return true
}

export async function requireSession() {
  if (!(await hasValidSession())) redirect('/login')
}

export async function redirectSignedIn() {
  if (await hasValidSession()) redirect('/conversations')
}
