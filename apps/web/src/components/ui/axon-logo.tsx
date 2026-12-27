import { AstronautHelmet } from './astronaut'
import { cn } from '@/lib/utils'

export function AxonLogo({ size = 28, className }: { size?: number; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-2 text-lg font-semibold tracking-[-0.045em]',
        className,
      )}
    >
      <AstronautHelmet size={size} />
      Axon
    </span>
  )
}
