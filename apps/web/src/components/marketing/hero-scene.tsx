import { Astronaut } from '@/components/ui/astronaut'
import styles from './hero-scene.module.css'

/** Two exchanges over the horizon: one question gets a cited answer, the other is handed to a person. */
export function HeroScene() {
  return (
    <div className={styles.scene} role="img" aria-label="Example questions and how Axon responds">
      <div className={styles.left}>
        <p className={styles.ask}>When is pickup available?</p>
        <div className={styles.reply}>
          <b data-tone="good">Answered</b>
          <p>Pickup is available at the front desk from 9 am to 6 pm.</p>
          <small>Store FAQ · Pickup</small>
        </div>
      </div>
      <div className={styles.right}>
        <p className={styles.ask}>Is parking available?</p>
        <div className={styles.reply}>
          <b data-tone="wait">Human review</b>
          <p>I couldn’t verify that. Please ask the support team to review your question.</p>
        </div>
      </div>
      <div className={styles.horizon}>
        <Astronaut play className={styles.astronaut} />
      </div>
    </div>
  )
}
