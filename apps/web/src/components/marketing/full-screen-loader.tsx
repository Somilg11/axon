import { TrazoIcon } from './trazo-icon'
import { PixelWave } from './pixel-wave'
import styles from './loading.module.css'

/** Full viewport route/session fallback. The pixel band travels down and back without delaying navigation. */
export function FullScreenLoader() {
  return (
    <div className={styles.overlay} role="status" aria-live="polite" aria-busy="true">
      <PixelWave className={styles.sweep} />
      <div className={styles.identity}>
        <span className={styles.logo}>
          <TrazoIcon name="mark" size={30} color="#fff" />
        </span>
        <span className={styles.wordmark}>axon</span>
        <span className={styles.caption}>Opening your workspace</span>
      </div>
      <span className="sr-only">Loading. Please wait.</span>
    </div>
  )
}
