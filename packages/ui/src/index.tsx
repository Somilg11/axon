import type { ReactNode } from 'react'
import { Card, CardHeader, CardTitle, CardContent } from './card'
import { Badge } from './badge'
export * from './card'
export * from './badge'
export * from './button'
export * from './skeleton'

/** Shared tenant and platform surfaces use the same density and status meanings (§9.3). */
export function Panel({
  title,
  children,
  className = '',
}: {
  title: string
  children: ReactNode
  className?: string
}) {
  return (
    <Card className={className}>
      <CardHeader className="border-border border-b py-4">
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent className="pt-4">{children}</CardContent>
    </Card>
  )
}

export function StatusPill({ children }: { children: ReactNode }) {
  const label = String(children ?? '')
  const variant = /FAILED|ESCALATED|URGENT/.test(label)
    ? 'danger'
    : /COMPLETE|SUCCEEDED|RESOLVED/.test(label)
      ? 'success'
      : /RUNNING|INVESTIGATING/.test(label)
        ? 'info'
        : 'outline'
  return (
    <Badge variant={variant} className="max-w-full shrink-0 font-mono text-[10px]">
      {label.replaceAll('_', ' ')}
    </Badge>
  )
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <p className="text-muted-foreground py-12 text-center text-[13px]">{children}</p>
}
