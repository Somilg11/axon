import { cn } from '@/lib/utils'

/** The bot's initial. Decorative: its name is always next to it. */
export function BotAvatar({
  name,
  size = 28,
  className,
}: {
  name: string
  size?: number
  className?: string
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'bg-primary text-primary-foreground grid shrink-0 select-none place-items-center font-semibold',
        className,
      )}
      style={{ width: size, height: size, borderRadius: size * 0.28, fontSize: size * 0.44 }}
    >
      {(name.trim()[0] ?? 'B').toUpperCase()}
    </span>
  )
}
