import { AstronautHelmet } from '@/components/ui/astronaut'
import styles from './kit.module.css'

export function Thinking({ label }: { label: string }) {
  return (
    <p role="status" className={styles.thinking}>
      <AstronautHelmet size={24} thinking />
      <span>{label}</span>
    </p>
  )
}
