import styles from './astronaut.module.css'

/**
 * Axon's mascot, drawn on a pixel grid. Letters pick a colour class:
 * w suit, s shade, v visor, h glint, p and m chest lights, g gloves and boots.
 */
const HELMET = [
  '....wwwwww....',
  '..wwwwwwwwww..',
  '.wwvvvvvvvvws.',
  '.wvhhvvvvvvvs.',
  '.wvhvvvvvvvvs.',
  '.wvvvvvvvvvvs.',
  '.wvvvvvvvvvvs.',
  '.wwvvvvvvvvss.',
  '..wwwwwwwwss..',
]
const TORSO = ['...wwwwwwws...', '...wwpmwwws...', '...wwwwwwws...', '...wwwwwwws...']
/** Two poses: resting, and arms and legs flung out. */
const REST = [
  '.ws........ws.',
  '.ws........ws.',
  '.ws........ws.',
  '.gg........gg.',
  '...www..wws...',
  '...ggg..ggg...',
]
const FLAIL = [
  'gg..........gg',
  '.www......wws.',
  '..ww......ws..',
  '..............',
  '..www....wws..',
  '.ggg......ggg.',
]
const SNOOZE = ['ssss', '..s.', '.s..', 'ssss']

/** One rectangle per run of equal pixels keeps the markup small. */
function pixels(rows: readonly string[], x = 0, y = 0) {
  return rows.flatMap((row, line) =>
    [...row.matchAll(/([a-z])\1*/g)].map((run) => (
      <rect
        key={`${line}-${run.index}`}
        x={x + run.index}
        y={y + line}
        width={run[0].length}
        height={1}
        className={styles[run[1]!]}
      />
    )),
  )
}

const EYES = (
  <g className={styles.eyes}>
    <rect x="4" y="4.5" width="1" height="2" />
    <rect x="9" y="4.5" width="1" height="2" />
  </g>
)

/**
 * A small figure in a lot of space: 42px at most, and a multiple of 14 so pixels stay whole.
 * `play` runs one loop: paddle, somersault, nap upside down, wake with a start, jet away.
 * Decorative: whatever he floats next to carries the meaning in words.
 */
export function Astronaut({
  size = 42,
  play = false,
  asleep = false,
  className = '',
}: {
  size?: 28 | 42
  play?: boolean
  asleep?: boolean
  className?: string
}) {
  return (
    <svg
      width={size}
      height={(size * 15) / 14}
      viewBox="0 0 14 15"
      shapeRendering="crispEdges"
      aria-hidden="true"
      data-asleep={asleep || undefined}
      data-play={play || undefined}
      className={`${styles.astronaut} ${styles.floating} ${className}`}
    >
      <g className={styles.tumble}>
        {play && (
          <g className={styles.jet}>
            <rect x="5" y="16" width="1" height="2" />
            <rect x="8" y="16" width="1" height="2" />
            <rect x="6" y="18" width="2" height="1" />
          </g>
        )}
        {pixels(TORSO, 0, 9)}
        <g className={styles.rest}>{pixels(REST, 0, 9)}</g>
        {play && <g className={styles.flail}>{pixels(FLAIL, 0, 9)}</g>}
        <g className={styles.head}>
          {pixels(HELMET)}
          {EYES}
        </g>
      </g>
      {play && (
        <>
          <g className={styles.snooze}>{pixels(SNOOZE, 16, 5)}</g>
          <g className={`${styles.snooze} ${styles.snoozeLate}`}>{pixels(SNOOZE, 20, -1)}</g>
          <g className={styles.startle}>
            <rect x="16" y="-1" width="1" height="4" />
            <rect x="16" y="4" width="1" height="1" />
          </g>
        </>
      )}
    </svg>
  )
}

/** The helmet alone: the logo, and the only part that still reads at 16px. */
export function AstronautHelmet({
  size = 24,
  thinking = false,
  className = '',
}: {
  size?: number
  thinking?: boolean
  className?: string
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0.5 -2 13 13"
      shapeRendering="crispEdges"
      aria-hidden="true"
      data-thinking={thinking || undefined}
      className={`${styles.astronaut} ${className}`}
    >
      {pixels(HELMET)}
      {EYES}
    </svg>
  )
}
