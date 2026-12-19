'use client'
import { useBot } from '@/components/portal/bot-workspace'
import { Activity } from '@/components/portal/bot-activity'
export default function Page() {
  const { bot } = useBot()
  return <Activity key={bot.id} path={'/bots/' + bot.id} botId={bot.id} />
}
