import { redirect } from 'next/navigation'
import { botPath } from '@/lib/bot-routes'
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  redirect(botPath((await params).id))
}
