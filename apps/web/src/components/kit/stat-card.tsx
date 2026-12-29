import styles from './kit.module.css'

/** One number and what it means, with its shape over the period once there is one. */
export function StatCard({
  label,
  value,
  detail,
  series,
}: {
  label: string
  value: number
  detail: string
  series: number[]
}) {
  const max = Math.max(...series, 0)
  const line = series
    .map((n, i) => `${(i / Math.max(1, series.length - 1)) * 100},${27 - (n / (max || 1)) * 24}`)
    .join(' ')
  return (
    <div className={styles.stat}>
      <dt>{label}</dt>
      <dd>
        {value.toLocaleString()}
        {max > 0 && series.length > 1 && (
          <svg viewBox="0 0 100 28" preserveAspectRatio="none" aria-hidden="true">
            <polyline points={line} />
          </svg>
        )}
      </dd>
      <p>{detail}</p>
    </div>
  )
}
