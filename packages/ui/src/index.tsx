import type { ReactNode } from 'react'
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
    <section data-slot="panel" className={className}>
      <h2 className="border-border border-b pb-2.5 text-[15px] font-semibold tracking-[-0.01em]">
        {title}
      </h2>
      <div className="pt-4">{children}</div>
    </section>
  )
}

export function StatusPill({ children }: { children: ReactNode }) {
  const label = String(children ?? '')
  const color = /FAILED|ESCALATED|URGENT/.test(label)
    ? 'var(--destructive)'
    : /COMPLETE|SUCCEEDED|RESOLVED/.test(label)
      ? 'var(--success)'
      : /RUNNING|INVESTIGATING/.test(label)
        ? 'var(--info)'
        : 'var(--input)'
  const words = label.replaceAll('_', ' ').toLowerCase()
  return (
    <span className="inline-flex max-w-full shrink-0 items-center gap-1.5 whitespace-nowrap text-[13px]">
      <i aria-hidden="true" className="size-2 rounded-full" style={{ background: color }} />
      {words.charAt(0).toUpperCase() + words.slice(1)}
    </span>
  )
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <p className="text-muted-foreground py-12 text-center text-[13px]">{children}</p>
}
