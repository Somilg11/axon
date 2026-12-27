import type { BotTone } from '@/lib/bot-tone'
import { StarBot } from '@/components/ui/star-bot'
import styles from './kit.module.css'

export function Thinking({ label, tone }: { label: string; tone?: BotTone }) {
  return (
    <p role="status" className={styles.thinking}>
      <StarBot size={34} mood="thinking" tone={tone} />
      <span>{label}</span>
    </p>
  )
}
