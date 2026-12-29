import type { ReactNode } from 'react'
export function PageHeading({
  title,
  description,
  action,
}: {
  title: string
  description: string
  action?: ReactNode
}) {
  return (
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h1>{title}</h1>
        <p className="text-muted-foreground mt-1 max-w-2xl">{description}</p>
      </div>
      {action}
    </header>
  )
}
