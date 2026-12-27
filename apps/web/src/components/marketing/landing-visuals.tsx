import { Check, CornerDownRight } from 'lucide-react'
import styles from './landing-visuals.module.css'

/** Decorative product mocks. The adjacent copy carries the meaning, so each is hidden from AT. */
export function EvidenceVisual() {
  return (
    <div className={styles.evidence} aria-hidden="true">
      <div className={styles.sources}>
        <span data-tone="blue">Pickup</span>
        <span data-tone="green">Delivery</span>
        <span data-tone="peach">Returns</span>
      </div>
      <svg viewBox="0 0 120 220" preserveAspectRatio="none">
        <path d="M0 34C70 34 50 110 120 110" data-live />
        <path d="M0 110H120" />
        <path d="M0 186C70 186 50 110 120 110" />
      </svg>
      <div className={styles.card}>
        <strong>When is pickup available?</strong>
        {['Right policy version', 'Passage answers the question', 'Still in effect'].map((text) => (
          <p key={text}>
            <Check size={14} /> {text}
          </p>
        ))}
        <footer>
          <CornerDownRight size={14} /> Quoted from Pickup
        </footer>
      </div>
    </div>
  )
}

export function VersionsVisual() {
  return (
    <div className={styles.card} aria-hidden="true">
      <strong>Store FAQ</strong>
      <div className={styles.row}>
        <span>Winter hours</span>
        <em>Draft</em>
      </div>
      <div className={styles.row}>
        <span>Standard hours</span>
        <em data-live>Published</em>
      </div>
      <div className={styles.row}>
        <span>Launch hours</span>
        <em>Archived</em>
      </div>
    </div>
  )
}

export function PlaygroundVisual() {
  return (
    <div className={styles.card} aria-hidden="true">
      <p className={styles.bubble}>Can weather delay delivery?</p>
      <p className={styles.quote}>Delivery takes 30 to 45 minutes. Weather can delay delivery.</p>
      <small>Test traffic · not counted as integration</small>
    </div>
  )
}

export function KeyVisual() {
  return (
    <div className={styles.card} aria-hidden="true">
      <strong>Integration key</strong>
      <code>axb_7Qd2••••••••••••</code>
      <div className={styles.buttons}>
        <span data-live>Rotate</span>
        <span>Revoke</span>
      </div>
    </div>
  )
}

export function UsageVisual() {
  return (
    <div className={styles.card} aria-hidden="true">
      <strong>
        Example week <small>Messages</small>
      </strong>
      <div className={styles.bars}>
        {[
          [38, 12],
          [52, 9],
          [44, 16],
          [66, 11],
          [58, 8],
          [30, 6],
          [47, 10],
        ].map(([answered, handoff], i) => (
          <span key={i}>
            <i style={{ height: handoff }} />
            <b style={{ height: answered }} />
          </span>
        ))}
      </div>
      <small className={styles.legend}>
        <b /> Answered <i /> Handed off
      </small>
    </div>
  )
}
