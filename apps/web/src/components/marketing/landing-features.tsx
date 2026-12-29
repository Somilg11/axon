import { BookOpenText } from 'lucide-react'
import { AstronautHelmet } from '@/components/ui/astronaut'
import { PixelIcon } from './stitch/pixel-icon'
import { StitchCanvas } from './stitch/stitch-canvas'
import { StitchPlot } from './stitch/stitch-plot'
import styles from './landing.module.css'

/** Answered and handed off per day. Together they make the 110 questions shown further down. */
const WEEK = [
  [10, 4],
  [14, 3],
  [12, 5],
  [16, 3],
  [13, 3],
  [8, 2],
  [13, 4],
] as const

function weekCells() {
  const answered: [number, number][] = []
  const handoff: [number, number][] = []
  WEEK.forEach(([a, h], day) => {
    for (let i = 0; i < a + h; i++) {
      const cell: [number, number] = [day * 3 + (i % 2), 9 - Math.floor(i / 2)]
      if (i < a) answered.push(cell)
      else handoff.push(cell)
    }
  })
  return { answered, handoff }
}

/** Product mocks are decorative: the heading and sentence under each carry the meaning. */
export function LandingFeatures() {
  const week = weekCells()
  return (
    <div className={styles.bento}>
      <article className={styles.wide}>
        <StitchCanvas pattern="canopy" className={styles.fill} />
        <div className={`${styles.reply} ${styles.sewn}`} aria-hidden="true">
          <p>
            <span className={styles.face}>
              <PixelIcon name="person" size={18} />
            </span>
            How long does delivery take?
          </p>
          <p>
            <AstronautHelmet size={28} className={styles.onLight} />
            Delivery takes 30 to 45 minutes. Weather can delay delivery.
          </p>
          <div>
            <BookOpenText size={16} /> Store FAQ, Delivery <em>Source</em>
          </div>
          <div>
            <BookOpenText size={16} /> Standard hours <em>Published version</em>
          </div>
        </div>
        <h3>Every answer brings its source</h3>
        <p>Customers read your words, and your app gets the passage they came from.</p>
      </article>

      <article className={`${styles.narrow} ${styles.sewn}`}>
        <ol className={styles.rules} aria-hidden="true">
          <li>
            <span data-tone="deep">
              <PixelIcon name="contact" size={18} />
            </span>
            <small>When</small> No passage answers it
          </li>
          <li>
            <span data-tone="lilac">
              <AstronautHelmet size={24} />
            </span>
            <small>Then</small> Say it can’t be verified
          </li>
          <li>
            <span>
              <PixelIcon name="person" size={18} />
            </span>
            <small>Then</small> Your app alerts your team
          </li>
        </ol>
        <h3>Handoffs</h3>
        <p>No match means no guess. A person takes it from there.</p>
      </article>

      <article className={`${styles.third} ${styles.sewn}`}>
        <div className={styles.versions} aria-hidden="true">
          <span>v1</span>
          <span>v2</span>
          <span>v3</span>
          <b data-tone="deep">Launch hours</b>
          <b data-tone="iris">Standard hours</b>
          <b data-tone="lilac">Winter hours, draft</b>
        </div>
        <h3>Versions</h3>
        <p>Draft, review, publish. A bot quotes the version you pin.</p>
      </article>

      <article className={`${styles.third} ${styles.sewn}`}>
        <div className={styles.usage} aria-hidden="true">
          <p>
            <strong>86</strong> of 110 answered, example week
          </p>
          <StitchPlot
            cols={20}
            rows={10}
            tones={[
              { color: '#a98ad9', cells: week.answered },
              { color: '#5b2bb0', cells: week.handoff },
            ]}
          />
        </div>
        <h3>Usage</h3>
        <p>See what was answered and, in darker thread, what went to your team.</p>
      </article>

      <article className={`${styles.third} ${styles.sewn}`}>
        <div className={styles.keys} aria-hidden="true">
          <span>
            <PixelIcon name="key" size={54} />
          </span>
          <code>axb_7Qd2••••••••••</code>
          <ul>
            <li>Can chat</li>
            <li>Nothing else</li>
          </ul>
        </div>
        <h3>Server keys</h3>
        <p>One key per bot, shown once and stored as a hash.</p>
      </article>
    </div>
  )
}
