import styles from './plush.module.css'

export type PlushTone = 'lilac' | 'night' | 'peach' | 'mint' | 'sky'

export type PlushMood = 'happy' | 'curious' | 'joy' | 'wink' | 'sleepy'

const eye = (x: number) => <rect x={x} y="296" width="42" height="84" rx="21" />

const FACES: Record<PlushMood, React.ReactNode> = {
  happy: (
    <>
      <g className={styles.eyes}>
        {eye(257)}
        {eye(341)}
      </g>
      <path className={styles.line} d="M298 408q22 22 44 0" />
    </>
  ),
  curious: (
    <>
      <path className={styles.line} d="M252 268q26-16 50-2M338 250q26-18 52 2" />
      <g className={styles.eyes}>
        <circle cx="278" cy="336" r="33" />
        <circle cx="364" cy="332" r="39" />
      </g>
      <g className={styles.pupils}>
        <circle cx="286" cy="328" r="16" />
        <circle cx="372" cy="322" r="18" />
      </g>
      <ellipse className={styles.fill} cx="322" cy="416" rx="12" ry="15" />
    </>
  ),
  joy: (
    <>
      <path className={styles.line} d="M246 350q30-42 58 0M336 350q30-42 58 0" />
      <path className={styles.fill} d="M284 394h72q-4 46-36 46t-36-46Z" />
      <path className={styles.tongue} d="M302 430q18-18 36 0-18 14-36 0Z" />
    </>
  ),
  wink: (
    <>
      <g className={styles.eyes}>{eye(257)}</g>
      <path className={styles.line} d="M336 344q30-20 56 4" />
      <path className={styles.line} d="M294 402q34 30 58-8" />
    </>
  ),
  sleepy: (
    <>
      <path className={styles.line} d="M250 346q27 24 54 0M336 346q27 24 54 0" />
      <ellipse className={styles.fill} cx="320" cy="408" rx="13" ry="10" />
      <path className={styles.zzz} d="M452 236h38l-38 44h38M512 170h28l-28 32h28" />
    </>
  ),
}

/** Plush version of the mascot for large, decorative scenes. The face is vector so it can blink. */
export function Plush({
  tone,
  mood = 'happy',
  look = 0,
  className = '',
  style,
}: {
  tone: PlushTone
  mood?: PlushMood
  /** Horizontal gaze, from -1 (left) to 1 (right). */
  look?: number
  className?: string
  style?: React.CSSProperties
}) {
  return (
    <span className={`${styles.plush} ${className}`} style={style} aria-hidden="true">
      <img src={`/crew/${tone}.webp`} alt="" width={640} height={640} decoding="async" />
      <svg viewBox="0 0 640 640">
        <g transform={`translate(${look * 22} 0)`}>
          <g className={styles.cheeks}>
            <ellipse cx="222" cy="392" rx="25" ry="15" />
            <ellipse cx="418" cy="392" rx="25" ry="15" />
          </g>
          {FACES[mood]}
        </g>
      </svg>
    </span>
  )
}
