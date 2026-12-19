'use client'

import { Button } from '@/components/ui/button'
import { TrazoIcon, type DrawingName } from '@/components/marketing/trazo-icon'

export function EmptyView({
  title,
  description,
  drawing = 'conversation',
  action,
  onAction,
}: {
  title: string
  description: string
  drawing?: DrawingName
  action?: string
  onAction?: () => void
}) {
  return (
    <div className="flex flex-col items-center px-6 py-14 text-center" role="status">
      <div className="mb-5 flex size-24 items-center justify-center rounded-full bg-purple-400/[0.04]">
        <TrazoIcon name={drawing} size={66} rotate={-7} color="#b79ad9" />
      </div>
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
