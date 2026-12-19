import * as React from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'

/**
 * In a resolution trace, colour is DATA, not decoration (docs/axon.md §9.3).
 * Each variant maps to one meaning and is used for nothing else:
 *   success  → verified / resolved
 *   warning  → awaiting approval / degraded
 *   danger   → policy blocked / failed verification
 *   info     → running
 *   outline  → neutral metadata
 */
const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-medium leading-4 transition-colors',
  {
    variants: {
      variant: {
        default: 'border-transparent bg-secondary text-secondary-foreground',
        outline: 'border-border text-muted-foreground',
        success:
          'border-transparent bg-[color-mix(in_oklch,var(--success)_18%,transparent)] text-[var(--success)]',
        warning:
          'border-transparent bg-[color-mix(in_oklch,var(--warning)_18%,transparent)] text-[var(--warning)]',
        danger:
          'border-transparent bg-[color-mix(in_oklch,var(--destructive)_18%,transparent)] text-[var(--destructive)]',
        info: 'border-transparent bg-[color-mix(in_oklch,var(--info)_18%,transparent)] text-[var(--info)]',
      },
    },
    defaultVariants: { variant: 'default' },
  },
)

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>, VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />
}

export { badgeVariants }
