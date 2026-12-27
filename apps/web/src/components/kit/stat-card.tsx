import type { ReactNode } from 'react'
import styles from './kit.module.css'

/** One number, what it means, and its shape over the selected days. */
export function StatCard({
  label,
  value,
  detail,
  icon,
  tone,
  series,
}: {
  label: string
  value: number
  detail: string
  icon: ReactNode
  tone: 'lilac' | 'mint' | 'peach' | 'rose'
  series: number[]
}) {
  const max = Math.max(1, ...series)
  const points = series.map((n, i) => [
    series.length > 1 ? (i / (series.length - 1)) * 100 : 50,
    30 - (n / max) * 26,
  ])
  const line = points.map(([x, y]) => `${x},${y}`).join(' ')
  return (
    <div className={styles.stat} data-tone={tone}>
      <dt>
        <span>{icon}</span>
        {label}
      </dt>
      <dd>{value.toLocaleString()}</dd>
      <p>{detail}</p>
      {points.length > 1 && (
        <svg viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden="true">
          <polygon points={`0,32 ${line} 100,32`} />
          <polyline points={line} />
        </svg>
      )}
    </div>
  )
}
