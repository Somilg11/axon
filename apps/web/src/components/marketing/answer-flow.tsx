import { BookOpenText, Headphones, MessageCircleQuestion, Quote, ScanSearch } from 'lucide-react'
import { MoonPhase } from './moon-phase'
import styles from './answer-flow.module.css'

const STEPS = [
  {
    phase: 0.14,
    icon: <MessageCircleQuestion />,
    title: 'Read',
    text: 'Your backend sends the customer’s message.',
  },
  {
    phase: 0.5,
    icon: <BookOpenText />,
    title: 'Find',
    text: 'Search the one policy version you published.',
  },
  {
    phase: 0.82,
    icon: <ScanSearch />,
    title: 'Check',
    text: 'The passage must fit the question and be in effect.',
  },
]

/** The bot path, as a moon that fills. Each step is one the product really performs. */
export function AnswerFlow() {
  return (
    <ol className={styles.flow}>
      {STEPS.map((step) => (
        <li key={step.title}>
          <MoonPhase phase={step.phase} className={styles.moon} />
          <h3>
            {step.icon} {step.title}
          </h3>
          <p>{step.text}</p>
        </li>
      ))}
      <li className={styles.fork}>
        <div data-tone="lilac">
          <MoonPhase phase={1} className={styles.moon} />
          <div>
            <h3>
              <Quote /> Quote it
            </h3>
            <p>The customer gets your words and the source.</p>
          </div>
        </div>
        <div data-tone="night">
          <MoonPhase phase={0} eclipse className={styles.moon} />
          <div>
            <h3>
              <Headphones /> Or call your team
            </h3>
            <p>No match, no guess. A person takes over.</p>
          </div>
        </div>
      </li>
    </ol>
  )
}
