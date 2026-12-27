import styles from './moon-phase.module.css'

/** Shared look for each phase: the lit edge runs from the right limb to the terminator. */
function litPath(phase: number) {
  if (phase >= 1) return 'M50 4a46 46 0 0 1 0 92a46 46 0 0 1 0-92Z'
  const bulge = Math.abs(phase * 2 - 1) * 46
  return `M50 4A46 46 0 0 1 50 96A${bulge} 46 0 0 ${phase < 0.5 ? 0 : 1} 50 4Z`
}

/**
 * The moon fills as a question gets closer to an answer. `eclipse` is a handoff:
 * the light is still there, it just comes from somebody else. Decorative.
 */
export function MoonPhase({
  phase,
  eclipse = false,
  className = '',
}: {
  phase: number
  eclipse?: boolean
  className?: string
}) {
  const id = `moon-${eclipse ? 'eclipse' : Math.round(phase * 100)}`
  return (
    <svg
      viewBox="0 0 100 100"
      aria-hidden="true"
      data-eclipse={eclipse || undefined}
      className={`${styles.moon} ${className}`}
    >
      <defs>
        <clipPath id={id}>
          <path d={litPath(phase)} />
        </clipPath>
      </defs>
      <circle cx="50" cy="50" r="46" className={styles.dark} />
      {!eclipse && (
        <g clipPath={`url(#${id})`}>
          <circle cx="50" cy="50" r="46" className={styles.lit} />
          <g className={styles.craters}>
            <circle cx="66" cy="30" r="9" />
            <circle cx="79" cy="53" r="5.5" />
            <circle cx="60" cy="69" r="11" />
            <circle cx="35" cy="42" r="7" />
            <circle cx="30" cy="66" r="4.5" />
            <circle cx="45" cy="19" r="4" />
          </g>
        </g>
      )}
    </svg>
  )
}
