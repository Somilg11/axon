'use client'
import { useBot } from '@/components/portal/bot-workspace'
import { Playground } from '@/components/portal/bot-playground'
export default function Page() {
  const { bot } = useBot()
  return <Playground key={bot.id} bot={bot} />
}
