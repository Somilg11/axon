import type { ReactNode } from 'react'
import { cascadeSquares, sharePercent } from '@/lib/cascade'
import styles from './answer-cascade.module.css'

export interface CascadeTier {
  name: string
  detail: string
  count: number
  tone: 'mint' | 'peach' | 'sky'
  icon: ReactNode
}

/** Where questions stop: every square is a question, in the row that settled it. */
export function AnswerCascade({
  input,
  tiers,
  footer,
}: {
  input: { title: string; subtitle: string; icon: ReactNode; children: ReactNode }
  tiers: CascadeTier[]
  footer?: ReactNode
}) {
  const { total, per, squares } = cascadeSquares(tiers.map((tier) => tier.count))
  return (
    <div className={styles.root}>
      <div className={styles.flow}>
        <section className={styles.card}>
          <header>
            <span className={styles.icon}>{input.icon}</span>
            <div>
              <h3>{input.title}</h3>
              <p>{input.subtitle}</p>
            </div>
          </header>
          <div className={styles.well}>{input.children}</div>
        </section>
        <svg
          className={styles.wires}
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          {tiers.map((tier, i) => {
            const y = ((i + 0.5) / tiers.length) * 100
            const path = `M0 50C55 50 45 ${y} 100 ${y}`
            return (
              <g key={tier.name} data-tone={tier.tone}>
                <path d={path} />
                {tier.count > 0 && <path d={path} data-live style={{ animationDelay: `${i}s` }} />}
              </g>
            )
          })}
        </svg>
        <ol className={styles.tiers}>
          {tiers.map((tier, i) => {
            const share = sharePercent(tier.count, total)
            return (
              <li key={tier.name} className={styles.card} data-tone={tier.tone}>
                <header>
                  <span className={styles.icon}>{tier.icon}</span>
                  <div>
                    <h3>{tier.name}</h3>
                    <p>{tier.detail}</p>
                  </div>
                  <strong
                    aria-label={`${share}% of questions, ${tier.count.toLocaleString()} in all`}
                  >
                    {share}%<small>{tier.count.toLocaleString()}</small>
                  </strong>
                </header>
                <div className={styles.squares} aria-hidden="true">
                  {Array.from({ length: squares[i]! }, (_, n) => (
                    <i key={n} style={{ animationDelay: `${Math.min(n * 7, 600)}ms` }} />
                  ))}
                </div>
              </li>
            )
          })}
        </ol>
      </div>
      <p className={styles.footer}>
        {total === 0
          ? 'No questions yet. '
          : per > 1
            ? `Each square is up to ${per.toLocaleString()} questions. `
            : 'Each square is one question. '}
        {footer}
      </p>
    </div>
  )
}
