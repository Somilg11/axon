import { AxonMark } from '@/components/ui/axon-mark'
import { Plush } from './plush'
import styles from './hero-crew.module.css'

/** The crew at work: one question gets a cited answer, the other is handed to a person. */
export function HeroCrew() {
  return (
    <div className={styles.scene} role="img" aria-label="The Axon crew answering example questions">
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
      <div className={styles.crew}>
        <Plush tone="sky" mood="curious" look={0.8} className={styles.sky} />
        <Plush tone="peach" mood="joy" look={0.5} className={styles.peach} />
        <Plush tone="mint" mood="wink" look={-0.5} className={styles.mint} />
        <Plush tone="night" mood="sleepy" look={-0.4} className={styles.night} />
        <Plush tone="lilac" className={styles.lead} />
        <span className={styles.laptop}>
          <AxonMark size={48} />
        </span>
      </div>
    </div>
  )
}
