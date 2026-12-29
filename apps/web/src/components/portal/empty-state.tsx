'use client'

import { Button } from '@/components/ui/button'
import { Astronaut } from '@/components/ui/astronaut'

export function EmptyView({
  title,
  description,
  action,
  onAction,
}: {
  title: string
  description: string
  action?: string
  onAction?: () => void
}) {
  return (
    <div className="flex flex-col items-center px-6 py-10 text-center" role="status">
      <Astronaut asleep className="mb-4" />
      <h3 className="text-[13px] font-medium">{title}</h3>
      <p className="text-muted-foreground mt-1 max-w-xs text-xs leading-5">{description}</p>
      {action && onAction && (
        <Button variant="outline" className="mt-4" onClick={onAction}>
          {action}
        </Button>
      )}
    </div>
  )
}
