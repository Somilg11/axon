import { redirectSignedIn } from '@/lib/session-server'
import { Landing } from '@/components/marketing/landing'

export default async function LandingPage() {
  await redirectSignedIn()
  return <Landing />
}
