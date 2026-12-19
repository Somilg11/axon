import { redirect } from 'next/navigation'
export default function Page() {
  redirect('/dashboard?tour=1')
}
