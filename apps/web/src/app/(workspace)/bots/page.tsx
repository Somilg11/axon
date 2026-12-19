import { redirect } from 'next/navigation'
import { Bots } from '@/components/portal/bots'
import { botPath, legacyBotSection } from '@/lib/bot-routes'
export default async function BotsPage({
  searchParams,
}: {
  searchParams: Promise<{ bot?: string; tab?: string }>
}) {
  const query = await searchParams
  if (query.bot && /^[a-f0-9-]{36}$/i.test(query.bot))
    redirect(botPath(query.bot, legacyBotSection(query.tab)))
  return <Bots />
}
