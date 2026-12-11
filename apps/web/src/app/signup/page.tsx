import type { Metadata } from 'next'
import { LoginForm } from '@/components/portal/login'
import { redirectSignedIn } from '@/lib/session-server'
export const metadata: Metadata = { title: 'Create your workspace' }
export default async function SignupPage() {
  await redirectSignedIn()
  return <LoginForm signup />
}
