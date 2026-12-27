'use client'

import { Button } from '@/components/ui/button'
import { StarBot, type BotMood } from '@/components/ui/star-bot'

export function EmptyView({
  title,
  description,
  mood = 'sleepy',
  action,
  onAction,
}: {
  title: string
  description: string
  mood?: BotMood
  action?: string
  onAction?: () => void
}) {
  return (
    <div className="flex flex-col items-center px-6 py-14 text-center" role="status">
      <StarBot size={92} mood={mood} className="mb-5" />
      <h3 className="text-[15px] font-medium tracking-tight">{title}</h3>
      <p className="text-muted-foreground mt-2 max-w-xs text-xs leading-6">{description}</p>
      {action && onAction && (
        <Button variant="outline" className="mt-5 border-purple-400/25" onClick={onAction}>
          {action}
        </Button>
      )}
    </div>
  )
}
