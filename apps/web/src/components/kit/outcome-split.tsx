import { sharePercent } from '@/lib/cascade'
import styles from './outcome-split.module.css'

/** Every question ends one of two ways. The bar is all of them; the lines below say what each part is. */
export function OutcomeSplit({ answered, handoffs }: { answered: number; handoffs: number }) {
  const total = answered + handoffs
  const parts = [
    { key: 'quoted', count: answered, label: 'Quoted from your policy' },
    { key: 'handoff', count: handoffs, label: 'Handed to your team' },
  ]
  return (
    <div className={styles.root}>
      <div className={styles.bar} aria-hidden="true">
        {parts.map((part) =>
          part.count > 0 ? (
            <i key={part.key} data-part={part.key} style={{ flexGrow: part.count }} />
          ) : null,
        )}
      </div>
      <dl>
        {parts.map((part) => (
          <div key={part.key} data-part={part.key}>
            <dt>{part.label}</dt>
            <dd>
              {sharePercent(part.count, total)}%<span>{part.count.toLocaleString()}</span>
            </dd>
          </div>
        ))}
      </dl>
    </div>
  )
}
