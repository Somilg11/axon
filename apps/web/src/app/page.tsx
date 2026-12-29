import type { Metadata } from 'next'
import { Landing } from '@/components/marketing/landing'
import { signupOpen } from '@/lib/api-config'
import { redirectSignedIn } from '@/lib/session-server'

export const metadata: Metadata = { robots: { index: true, follow: true } }

export default async function LandingPage() {
  // The public page must stay up when the API is down, even for a visitor with a stale cookie.
  await redirectSignedIn({ tolerateOutage: true })
  return <Landing signupOpen={signupOpen()} />
}
