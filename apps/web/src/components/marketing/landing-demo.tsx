'use client'

import { useState } from 'react'
import { Activity, Bot, CircleCheck, KeyRound, TriangleAlert } from 'lucide-react'
import { AstronautHelmet } from '@/components/ui/astronaut'
import styles from './landing-demo.module.css'

const POLICY = [
  { heading: 'Pickup', text: 'Pickup is available at the front desk from 9 am to 6 pm.' },
  { heading: 'Delivery', text: 'Delivery takes 30 to 45 minutes. Weather can delay delivery.' },
]

const CASES = [
  { tab: 'Covered', question: 'When is pickup available?', section: 0 },
  { tab: 'Also covered', question: 'How long does delivery take?', section: 1 },
  { tab: 'Not covered', question: 'Is parking available?', section: null },
] as const

/** A scripted Playground. The wording matches what the bot returns for these outcomes. */
export function LandingDemo() {
  const [index, setIndex] = useState(0)
  const active = CASES[index]!
  const match = active.section === null ? null : POLICY[active.section]!
  return (
    <>
      <div className={styles.tabs} role="group" aria-label="Example questions">
        {CASES.map((item, i) => (
          <button
            key={item.tab}
            type="button"
            aria-pressed={i === index}
            onClick={() => setIndex(i)}
          >
            {item.tab}
          </button>
        ))}
      </div>
      <div className={styles.window}>
        <aside className={styles.sidebar} aria-hidden="true">
          <strong>
            <AstronautHelmet size={20} /> Store support
          </strong>
          <span>
            <KeyRound size={14} /> Integration
          </span>
          <span>
            <Activity size={14} /> Usage
          </span>
          <span data-active>
            <Bot size={14} /> Playground
          </span>
        </aside>
        <div className={styles.chat} aria-live="polite">
          <header>
            Playground <em>Example</em>
          </header>
          <div className={styles.thread} key={index}>
            <p className={styles.question}>{active.question}</p>
            <div className={styles.answer}>
              {match ? (
                <>
                  <b data-tone="good">
                    <CircleCheck size={13} aria-hidden /> Answered
                  </b>
                  <i>Published policy matched</i>
                  <p>{match.text}</p>
                  <small>Source: Store FAQ · {match.heading}</small>
                </>
              ) : (
                <>
                  <b data-tone="wait">
                    <TriangleAlert size={13} aria-hidden /> Human review
                  </b>
                  <i>Evidence is ambiguous or insufficient</i>
                  <p>
                    I couldn’t verify that. Please ask the support team to review your question.
                  </p>
                  <small>Your app routes this to your team</small>
                </>
              )}
            </div>
          </div>
        </div>
        <div className={styles.policy}>
          <header>
            Store FAQ <em>Published</em>
          </header>
          {POLICY.map((section, i) => (
            <div key={section.heading} data-match={active.section === i || undefined}>
              <h3>{section.heading}</h3>
              <p>{section.text}</p>
            </div>
          ))}
        </div>
      </div>
    </>
  )
}
