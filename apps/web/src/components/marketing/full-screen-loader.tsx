import { AstronautHelmet } from '@/components/ui/astronaut'
import { Marks } from './stitch/stitch-plot'
import styles from './loading.module.css'

const STITCHES = [0, 1, 2, 3, 4, 5, 6]

/** Public pages wait on the same linen as the landing page, with a row being sewn. */
export function FullScreenLoader() {
  return (
    <div className={styles.overlay} role="status" aria-label="Loading page" data-public>
      <AstronautHelmet size={40} thinking />
      <div className={styles.row} aria-hidden="true">
        {STITCHES.map((i) => (
          <span key={i} style={{ animationDelay: `${i * 0.12}s` }}>
            <Marks />
          </span>
        ))}
      </div>
    </div>
  )
}
