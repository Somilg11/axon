import type { Metadata } from 'next'
import { LoginForm } from '@/components/portal/login'
import { redirect } from 'next/navigation'
import { signupOpen } from '@/lib/api-config'
import { redirectSignedIn } from '@/lib/session-server'
export const metadata: Metadata = { title: 'Create your workspace' }
export default async function SignupPage() {
  await redirectSignedIn()
  if (!signupOpen()) redirect('/login')
  return <LoginForm signup />
}
