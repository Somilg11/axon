import type { Metadata } from 'next'
import { LoginForm } from '@/components/portal/login'
import { signupOpen } from '@/lib/api-config'
import { redirectSignedIn } from '@/lib/session-server'
export const metadata: Metadata = { title: 'Sign in' }
export default async function LoginPage() {
  await redirectSignedIn()
  return <LoginForm signupOpen={signupOpen()} />
}
