import { BookOpenText, Headphones, MessageCircleQuestion, Quote, ScanSearch } from 'lucide-react'
import { Plush, type PlushMood, type PlushTone } from './plush'
import styles from './answer-flow.module.css'

const STEPS = [
  {
    tone: 'sky',
    mood: 'curious',
    icon: <MessageCircleQuestion />,
    title: 'Read',
    says: 'A new question!',
    text: 'Your backend sends the customer’s message.',
  },
  {
    tone: 'peach',
    mood: 'joy',
    icon: <BookOpenText />,
    title: 'Find',
    says: 'It’s under Pickup.',
    text: 'Search the one policy version you published.',
  },
  {
    tone: 'mint',
    mood: 'wink',
    icon: <ScanSearch />,
    title: 'Check',
    says: 'This really answers it.',
    text: 'The passage must fit the question and be in effect.',
  },
] as const satisfies ReadonlyArray<{
  tone: PlushTone
  mood: PlushMood
  icon: React.ReactNode
  title: string
  says: string
  text: string
}>

/** The bot path, told by the crew. Each step is one the product really performs. */
export function AnswerFlow() {
  return (
    <ol className={styles.flow}>
      {STEPS.map((step) => (
        <li key={step.title} data-tone={step.tone}>
          <span className={styles.bubble}>{step.says}</span>
          <Plush tone={step.tone} mood={step.mood} look={0.6} className={styles.bot} />
          <h3>
            {step.icon} {step.title}
          </h3>
          <p>{step.text}</p>
        </li>
      ))}
      <li className={styles.fork}>
        <div data-tone="lilac">
          <Plush tone="lilac" className={styles.bot} />
          <div>
            <h3>
              <Quote /> Quote it
            </h3>
            <p>The customer gets your words and the source.</p>
          </div>
        </div>
        <div data-tone="night">
          <Plush tone="night" mood="curious" look={-0.5} className={styles.bot} />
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
