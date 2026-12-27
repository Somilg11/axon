import type { BotTone } from '@/lib/bot-tone'
import { ANTENNA_PATH, MOON_PATH, STAR_PATH } from './star-shape'
import styles from './star-bot.module.css'

export type BotMood = 'happy' | 'thinking' | 'sleepy' | 'wow' | 'joy' | 'wink' | 'curious'

/** Resting expression per colour, so bots can be told apart by face as well. */
export const RESTING_FACE: Record<BotTone, BotMood> = {
  lilac: 'happy',
  peach: 'joy',
  mint: 'wink',
  sky: 'curious',
  rose: 'wow',
}

/** The Axon mascot. Decorative: whatever it accompanies carries the meaning in words. */
export function StarBot({
  size = 48,
  tone = 'lilac',
  mood: requested,
  className = '',
}: {
  size?: number
  tone?: BotTone
  mood?: BotMood
  className?: string
}) {
  const mood = requested ?? RESTING_FACE[tone]
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 120 120"
      aria-hidden="true"
      data-tone={tone}
      data-mood={mood}
      className={`${styles.bot} ${className}`}
    >
      <g className={styles.antenna}>
        <path d={ANTENNA_PATH} className={styles.stalk} />
        <path d={MOON_PATH} className={styles.moon} />
      </g>
      <path d={STAR_PATH} className={styles.body} />
      <ellipse
        cx="46"
        cy="43"
        rx="15"
        ry="7"
        transform="rotate(-38 46 43)"
        className={styles.shine}
      />
      <g className={styles.cheeks}>
        <ellipse cx="33" cy="77" rx="6" ry="4" />
        <ellipse cx="87" cy="77" rx="6" ry="4" />
      </g>
      {mood === 'sleepy' ? (
        <path d="M39 66q6 6 13 0M68 66q6 6 13 0" className={styles.line} />
      ) : mood === 'joy' ? (
        <path d="M38 68q7-11 14 0M68 68q7-11 14 0" className={styles.line} />
      ) : (
        <g className={styles.eyes}>
          <rect x="40" y="54" width="12" height="22" rx="6" />
          {mood !== 'wink' && (
            <rect
              x={mood === 'curious' ? 66 : 68}
              y={mood === 'curious' ? 50 : 54}
              width={mood === 'curious' ? 16 : 12}
              height={mood === 'curious' ? 26 : 22}
              rx={mood === 'curious' ? 8 : 6}
            />
          )}
        </g>
      )}
      {mood === 'wink' && <path d="M67 67q7-6 14 1" className={styles.line} />}
      {mood === 'joy' ? (
        <path d="M51 79h18q-1 12-9 12t-9-12Z" className={styles.mouth} />
      ) : mood === 'wow' || mood === 'curious' ? (
        <ellipse cx="60" cy="84" rx="4" ry="5" className={styles.mouth} />
      ) : (
        <path d={mood === 'thinking' ? 'M56 84h8' : 'M54 82q6 6 12 0'} className={styles.line} />
      )}
    </svg>
  )
}
