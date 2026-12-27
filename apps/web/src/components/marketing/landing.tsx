import Link from 'next/link'
import { ArrowRight, ArrowUpRight, BookOpenCheck, Headphones, MessagesSquare } from 'lucide-react'
import { StarBot } from '@/components/ui/star-bot'
import { AnswerCascade } from '@/components/kit/answer-cascade'
import { AnswerFlow } from './answer-flow'
import { HeroCrew } from './hero-crew'
import { LandingDemo } from './landing-demo'
import { Plush, type PlushMood, type PlushTone } from './plush'
import {
  EvidenceVisual,
  KeyVisual,
  PlaygroundVisual,
  UsageVisual,
  VersionsVisual,
} from './landing-visuals'
import styles from './landing.module.css'

const FEATURES = [
  {
    title: 'Versioned policies',
    text: 'Review a draft, publish it, and pin a bot to that version. Archive it and the bot stops quoting it.',
    accent: '#9fbfe8',
    visual: <VersionsVisual />,
  },
  {
    title: 'Playground',
    text: 'Ask the question your customers will ask. Test traffic stays separate from the real thing.',
    accent: '#7ed9ae',
    visual: <PlaygroundVisual />,
  },
  {
    title: 'Server-side keys',
    text: 'One key per bot, shown once, stored as a hash. It can chat and do nothing else.',
    accent: '#c39cf5',
    visual: <KeyVisual />,
  },
  {
    title: 'Usage you can read',
    text: 'See what was answered, what was handed off, and why. Unknown costs are never shown as zero.',
    accent: '#ffb486',
    visual: <UsageVisual />,
  },
]

const STEPS: ReadonlyArray<{ tone: PlushTone; mood: PlushMood; title: string; text: string }> = [
  {
    tone: 'peach',
    mood: 'joy',
    title: 'Publish',
    text: 'Paste your FAQ, one topic per heading. Review it, publish it.',
  },
  {
    tone: 'lilac',
    mood: 'happy',
    title: 'Create',
    text: 'Name a bot, pick its tone, pin the policy it may quote.',
  },
  {
    tone: 'mint',
    mood: 'wink',
    title: 'Test',
    text: 'Ask one thing it knows and one it doesn’t. See both outcomes.',
  },
  {
    tone: 'sky',
    mood: 'curious',
    title: 'Connect',
    text: 'Copy a key to your backend and send the first real question.',
  },
]

const REQUEST = `const reply = await fetch(AXON_CHAT_URL, {
  method: 'POST',
  headers: {
    authorization: \`Bearer \${AXON_INTEGRATION_KEY}\`,
    'content-type': 'application/json',
  },
  body: JSON.stringify({
    customer: 'cus_8f2',
    session: 'thread_41',
    requestId: message.id,
    question: 'Pickup?',
  }),
})`

/**
 * Public page. Every claim here maps to something the bot path does today, and
 * every mock shows a state the product can produce (docs/direction.md).
 */
export function Landing({ signupOpen }: { signupOpen: boolean }) {
  const start = signupOpen
    ? { href: '/signup' as const, label: 'Create a workspace' }
    : { href: '/login' as const, label: 'Open workspace' }
  return (
    <div className={styles.page}>
      <a href="#main" className={styles.skip}>
        Skip to content
      </a>
      <div className={styles.hero}>
        <header className={styles.header}>
          <Link href="/" className={styles.logo} aria-label="Axon home">
            <StarBot size={38} />
            Axon
          </Link>
          <nav aria-label="Main navigation" className={styles.nav}>
            <a href="#outcomes">How it answers</a>
            <a href="#features">Features</a>
            <a href="#integrate">Integrate</a>
            <a href="#start">Get started</a>
          </nav>
          <Link href="/login" className={`${styles.pill} ${styles.small}`}>
            Sign in <ArrowUpRight size={15} aria-hidden />
          </Link>
        </header>
        <div className={styles.intro}>
          <h1>
            Your policy.
            <span>
              Cited answers.
              <svg viewBox="0 0 490 24" aria-hidden="true" preserveAspectRatio="none">
                <path d="M3 13C120 4 330 1 486 11c-52 0-98 3-138 10" />
              </svg>
            </span>
          </h1>
          <p>
            A support bot for your app. It answers from what you published, shows the source, and
            asks your team when it can’t.
          </p>
          <div className={styles.actions}>
            <Link href={start.href} className={`${styles.pill} ${styles.primary}`}>
              {start.label} <ArrowRight size={17} aria-hidden />
            </Link>
            <a href="#outcomes" className={styles.pill}>
              See an answer
            </a>
          </div>
        </div>
        <div className={styles.moon} aria-hidden="true">
          <img src="/moon.webp" alt="" width={2000} height={667} fetchPriority="high" />
        </div>
        <HeroCrew />
      </div>

      <main id="main">
        <section id="outcomes" className={styles.peach}>
          <h2>One policy. Two honest outcomes.</h2>
          <p>
            Axon either quotes a passage you published or hands the question back. There is no
            third, made-up answer.
          </p>
          <LandingDemo />
        </section>

        <section id="features" className={styles.dark}>
          <div className={styles.heading}>
            <h2>
              Meet the crew <span>behind every answer.</span>
            </h2>
            <p>Three checks, then a quote or a person. Nothing in between.</p>
          </div>
          <AnswerFlow />
          <div className={styles.split}>
            <div>
              <h2>
                Evidence <span>first</span>
              </h2>
              <p>
                Each question is matched against the sections of one published version. The best
                passage has to actually answer it, and still be in effect, before a customer sees
                it.
              </p>
            </div>
            <EvidenceVisual />
          </div>
          <div className={styles.cascade}>
            <div className={styles.heading}>
              <h2>See where questions stop.</h2>
              <p>
                Your dashboard shows how many the bot settled and how many went to your team, so you
                know which policy to write next.
              </p>
            </div>
            <AnswerCascade
              input={{
                title: 'Questions',
                subtitle: 'Example week',
                icon: <MessagesSquare />,
                children: <p>“Can weather delay delivery?”</p>,
              }}
              tiers={[
                {
                  name: 'Answered',
                  detail: 'Quoted from your policy',
                  count: 86,
                  tone: 'mint',
                  icon: <BookOpenCheck />,
                },
                {
                  name: 'Your team',
                  detail: 'Handed off for review',
                  count: 24,
                  tone: 'peach',
                  icon: <Headphones />,
                },
              ]}
              footer="Example data, not a benchmark."
            />
          </div>
          <div className={styles.features}>
            {FEATURES.map((feature) => (
              <article
                key={feature.title}
                style={{ '--accent': feature.accent } as React.CSSProperties}
              >
                <h3>{feature.title}</h3>
                <p>{feature.text}</p>
                <div className={styles.visual}>{feature.visual}</div>
              </article>
            ))}
          </div>
        </section>

        <section id="integrate" className={styles.lilac}>
          <div>
            <h2>One request from your backend</h2>
            <p>
              You authenticate the customer. Axon returns an answer with its citation, or a handoff
              for your own support flow. Retry with the same ID and it counts once.
            </p>
            <p className={styles.fine}>
              Read-only by design. The bot cannot issue refunds or change an order.
            </p>
          </div>
          <pre tabIndex={0} aria-label="Example Node.js request">
            <code>{REQUEST}</code>
          </pre>
        </section>

        <section id="start" className={styles.start}>
          <div className={styles.heading}>
            <h2>
              Four steps. <span>We’ll walk you through.</span>
            </h2>
            <p>A guided tour points at each screen the first time you sign in.</p>
          </div>
          <ol className={styles.steps}>
            {STEPS.map((step, i) => (
              <li key={step.title} data-tone={step.tone}>
                <Plush
                  tone={step.tone}
                  mood={step.mood}
                  look={i % 2 ? -0.4 : 0.4}
                  className={styles.stepBot}
                />
                <h3>
                  <span>{i + 1}</span>
                  {step.title}
                </h3>
                <p>{step.text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className={styles.closing}>
          <h2>Start with one FAQ.</h2>
          <p>Publish it, ask it something hard, and see what it does.</p>
          <div className={styles.actions}>
            <Link href={start.href} className={`${styles.pill} ${styles.primary}`}>
              {start.label} <ArrowRight size={17} aria-hidden />
            </Link>
            {signupOpen && (
              <Link href="/login" className={styles.pill}>
                Sign in
              </Link>
            )}
          </div>
          {!signupOpen && <p className={styles.fine}>New workspaces are by invitation for now.</p>}
          <Plush tone="lilac" look={-1} className={styles.closingBot} />
          <Plush tone="peach" mood="sleepy" className={styles.closingFriend} />
        </section>
      </main>
      <footer className={styles.footer}>
        <span className={styles.logo}>
          <StarBot size={28} />
          Axon
        </span>
        <p>Customer support answers your app can cite.</p>
        <small>Made by Somil</small>
      </footer>
    </div>
  )
}
