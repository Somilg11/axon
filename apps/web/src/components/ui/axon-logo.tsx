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
      {/* The helmet is white, so it always sits on its own patch of night. */}
      <AstronautHelmet
        size={size}
        className="rounded-[6px] bg-[#20123f] p-px [--suit-shade:#b7a5da] [--suit:#f4effc]"
      />
      Axon
    </span>
  )
}
