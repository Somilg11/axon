'use client'

import { useState } from 'react'
import { ArrowRight } from 'lucide-react'
import { PixelIcon, type PixelIconName } from './stitch/pixel-icon'
import styles from './landing.module.css'

const CASES: {
  topic: string
  icon: PixelIconName
  question: string
  answer: string
  source: string | null
}[] = [
  {
    topic: 'Delivery',
    icon: 'delivery',
    question: 'Can weather delay delivery?',
    answer: 'Delivery takes 30 to 45 minutes. Weather can delay delivery.',
    source: 'Store FAQ, Delivery',
  },
  {
    topic: 'Pickup',
    icon: 'pickup',
    question: 'When is pickup available?',
    answer: 'Pickup is available at the front desk from 9 am to 6 pm.',
    source: 'Store FAQ, Pickup',
  },
  {
    topic: 'Parking',
    icon: 'stores',
    question: 'Is parking available?',
    answer: 'I couldn’t verify that. Please ask the support team to review your question.',
    source: null,
  },
]

/** A scripted example. The wording matches what the bot returns for these outcomes. */
export function AskCard() {
  const [index, setIndex] = useState(0)
  const [asked, setAsked] = useState(false)
  const active = CASES[index]!
  return (
    <div className={`${styles.ask} ${styles.sewn}`} id="ask">
      <p className={styles.askQuestion} key={active.topic}>
        {active.question}
        <i aria-hidden="true" />
      </p>
      <div className={styles.askReply} aria-live="polite">
        {asked ? (
          <div key={index}>
            <p>{active.answer}</p>
            <small data-tone={active.source ? 'answered' : 'handoff'}>
              {active.source ? `Answered from ${active.source}` : 'Handed to your team'}
            </small>
          </div>
        ) : (
          <p className={styles.askHint}>This example bot has read one short store FAQ.</p>
        )}
      </div>
      <div className={styles.askBar}>
        <div role="group" aria-label="Example questions">
          {CASES.map((item, i) => (
            <button
              key={item.topic}
              type="button"
              aria-pressed={i === index}
              onClick={() => {
                setIndex(i)
                setAsked(false)
              }}
            >
              <PixelIcon name={item.icon} size={16} /> {item.topic}
            </button>
          ))}
        </div>
        <button type="button" className={styles.askSend} onClick={() => setAsked(true)}>
          <span className={styles.tab} data-tone="lilac">
            Ask the bot
          </span>
          <span className={styles.tab} data-tone="pale" data-icon>
            <ArrowRight size={16} aria-hidden />
          </span>
        </button>
      </div>
    </div>
  )
}
