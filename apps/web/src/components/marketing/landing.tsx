import type { ReactNode } from 'react'
import Link from 'next/link'
import { ArrowRight, Check, Plus } from 'lucide-react'
import { Astronaut, AstronautHelmet } from '@/components/ui/astronaut'
import { AskCard } from './ask-card'
import { LandingFeatures } from './landing-features'
import { PixelIcon, type PixelIconName } from './stitch/pixel-icon'
import { StitchCanvas } from './stitch/stitch-canvas'
import { Marks, StitchPlot } from './stitch/stitch-plot'
import styles from './landing.module.css'

const TOPICS: { name: string; icon: PixelIconName }[] = [
  { name: 'Delivery', icon: 'delivery' },
  { name: 'Pickup', icon: 'pickup' },
  { name: 'Returns', icon: 'returns' },
  { name: 'Hours', icon: 'hours' },
  { name: 'Warranty', icon: 'warranty' },
  { name: 'Sizing', icon: 'sizing' },
  { name: 'Payments', icon: 'payments' },
  { name: 'Gifts', icon: 'gifts' },
  { name: 'Stores', icon: 'stores' },
  { name: 'Accounts', icon: 'accounts' },
  { name: 'Allergens', icon: 'allergens' },
  { name: 'Contact', icon: 'contact' },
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
    question: 'When is pickup available?',
  }),
})`

const FAQ = [
  {
    q: 'What is Axon?',
    a: 'A support bot for your app that answers only from policies you have published. It shows the source of every answer and hands everything else to your team.',
  },
  {
    q: 'What happens when it doesn’t know?',
    a: 'The customer is told the answer could not be verified, and your app receives a handoff. You route it through the support process you already have. Axon does not open a helpdesk ticket for you.',
  },
  {
    q: 'Can it issue refunds or change orders?',
    a: 'No. Axon is read-only. It can quote a policy about refunds, but it cannot touch a customer’s money or order.',
  },
  {
    q: 'Do I need a paid AI provider?',
    a: 'No. Retrieval runs on local models, on your own machine. Hosted models are optional and meant for trials with synthetic data.',
  },
  {
    q: 'Where are customer questions stored?',
    a: 'In the Postgres database you run. Questions are redacted before they are saved. They do not expire automatically yet, so plan your own retention.',
  },
  {
    q: 'How do I change an answer?',
    a: 'Edit the policy, review the draft and publish it as a new version. Archive a version and the bot stops quoting it.',
  },
]

/** A full-width seam. The stitches sit where it crosses the page frame. */
function Seam() {
  return (
    <div className={styles.seam} aria-hidden="true">
      <span>
        <Marks className={styles.mark} />
        <Marks className={styles.mark} />
      </span>
    </div>
  )
}

function TabLink({
  href,
  children,
  tone = 'cream',
  arrow = 'lilac',
  wide = false,
}: {
  href: '/login' | '/signup' | `#${string}`
  children: ReactNode
  tone?: 'cream' | 'lilac'
  arrow?: 'lilac' | 'pale' | 'cream'
  wide?: boolean
}) {
  return (
    <Link href={href} className={styles.tabs} data-wide={wide || undefined}>
      <span className={styles.tab} data-tone={tone}>
        {children}
      </span>
      <span className={styles.tab} data-tone={arrow} data-icon>
        <ArrowRight size={16} aria-hidden />
      </span>
    </Link>
  )
}

function ProductWindow() {
  return (
    <div className={styles.stage}>
      <StitchCanvas pattern="curtain" className={styles.fill} />
      <div className={`${styles.window} ${styles.sewn}`} aria-hidden="true">
        <header>
          <AstronautHelmet size={24} className={styles.onLight} />
          Store support <i>/</i> <b>Playground</b>
          <span className={styles.tab} data-tone="dark">
            Publish
          </span>
        </header>
        <div className={styles.pane}>
          <h4>
            <PixelIcon name="page" size={16} /> Knowledge
          </h4>
          <small>Published</small>
          <p data-active>
            Standard hours <em>v2</em>
          </p>
          <p>
            Returns and refunds <em>v4</em>
          </p>
          <p>
            Warranty terms <em>v1</em>
          </p>
          <small>Draft</small>
          <p>
            Winter hours <em>v3</em>
          </p>
          <p>
            Gift wrapping <em>v1</em>
          </p>
          <small>Archived</small>
          <p>
            Launch hours <em>v1</em>
          </p>
        </div>
        <div className={styles.pane}>
          <h4>
            <PixelIcon name="check" size={16} /> Policy
          </h4>
          <h5>Standard hours</h5>
          <strong>Delivery</strong>
          <p>Delivery takes 30 to 45 minutes. Weather can delay delivery.</p>
          <strong>Before it is quoted</strong>
          <ul>
            <li>
              <Check size={12} /> Right policy version
            </li>
            <li>
              <Check size={12} /> Passage answers the question
            </li>
            <li>
              <Check size={12} /> Still in effect
            </li>
          </ul>
          <blockquote>
            <small>Quoted</small>
            Pickup is available at the front desk from 9 am to 6 pm.
          </blockquote>
        </div>
        <div className={styles.pane}>
          <h4>
            <PixelIcon name="contact" size={16} /> Playground
          </h4>
          <div className={styles.line}>
            <span className={styles.face}>
              <PixelIcon name="person" size={16} />
            </span>
            <p>
              <b>You</b> When is pickup available?
            </p>
          </div>
          <div className={styles.line}>
            <span className={styles.face} data-tone="dark">
              <AstronautHelmet size={24} />
            </span>
            <p>
              <b>Store support</b> Pickup is available at the front desk from 9 am to 6 pm.
              <em>
                <PixelIcon name="page" size={14} /> Store FAQ, Pickup
              </em>
            </p>
          </div>
          <div className={styles.line}>
            <span className={styles.face}>
              <PixelIcon name="person" size={16} />
            </span>
            <p>
              <b>You</b> Is parking available?
            </p>
          </div>
          <div className={styles.line}>
            <span className={styles.face} data-tone="dark">
              <AstronautHelmet size={24} />
            </span>
            <p>
              <b>Store support</b> I couldn’t verify that. Please ask the support team to review
              your question.
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}

const QUESTIONS = Array.from({ length: 110 }, (_, i) => [Math.floor(i / 5), i % 5] as const)

/**
 * Public page. Every claim here maps to something the bot path does today, and
 * every mock shows a state the product can produce (docs/direction.md).
 */
export function Landing({ signupOpen }: { signupOpen: boolean }) {
  const start = signupOpen
    ? { href: '/signup' as const, label: 'Create a workspace' }
    : { href: '/login' as const, label: 'Open workspace' }

  const setups = [
    {
      name: 'Try it',
      size: 'Laptop',
      note: 'Synthetic data, nothing to pay for',
      link: { href: '#ask' as const, label: 'Ask the example bot' },
      art: null,
      points: [
        'Node.js 22 and Docker',
        'Local retrieval models',
        'No AI provider key',
        'Sample policy included',
        'Sample customer app',
      ],
    },
    {
      name: 'Pilot',
      badge: 'Start here',
      size: 'One host',
      note: 'For a private pilot with your team',
      link: start,
      art: 'ridge' as const,
      points: [
        'Everything on one machine',
        'Automatic HTTPS',
        'Restricted database role',
        'A separate key for every bot',
        'Deployment runbook',
      ],
    },
    {
      name: 'Operate it',
      size: 'Your stack',
      note: 'Run both services yourself',
      link: { href: '#integrate' as const, label: 'See the request' },
      art: 'fringe' as const,
      points: [
        'Your Postgres with pgvector',
        'Your Redis',
        'Your network and secrets',
        'Readiness endpoint',
        'Optional hosted models',
      ],
    },
  ]

  return (
    <div className={styles.page} id="top" data-public>
      <a href="#main" className={styles.skip}>
        Skip to content
      </a>

      <header className={styles.header}>
        <div className={styles.frame}>
          <Link href="/" className={styles.logo} aria-label="Axon home">
            <AstronautHelmet size={32} />
            Axon
          </Link>
          <nav aria-label="Main navigation" className={styles.nav}>
            <a href="#platform" className={styles.tab}>
              Product
            </a>
            <a href="#features" className={styles.tab}>
              Features
            </a>
            <a href="#integrate" className={styles.tab}>
              Integrate
            </a>
            <a href="#faq" className={styles.tab}>
              FAQ
            </a>
            <TabLink href="/login" tone="lilac" arrow="cream">
              Sign in
            </TabLink>
          </nav>
        </div>
      </header>
      <Seam />

      <main id="main">
        <section className={styles.hero}>
          <StitchCanvas pattern="valley" className={styles.valley} />
          <div className={styles.frame}>
            <p className={styles.label}>Customer support bot</p>
            <h1>
              Answers from your policy, <span>never from thin air</span>
            </h1>
            <p className={styles.lead}>
              Publish what your team already knows. Axon quotes it to customers, shows the source,
              and calls a person when it can’t.
            </p>
            <AskCard />
            <p className={styles.or}>
              or <Link href={start.href}>{start.label.toLowerCase()}</Link>
            </p>
            <Astronaut play className={styles.astronaut} />
          </div>
        </section>
        <Seam />

        <section aria-labelledby="topics">
          <div className={`${styles.frame} ${styles.bar}`}>
            <h2 id="topics">If you can write it down, your bot can quote it</h2>
            <TabLink href="#how">See how it works</TabLink>
          </div>
          <Seam />
          <div className={styles.frame}>
            <ul className={styles.topics}>
              {TOPICS.map((topic) => (
                <li key={topic.name}>
                  <PixelIcon name={topic.icon} /> {topic.name}
                </li>
              ))}
            </ul>
          </div>
        </section>
        <Seam />

        <section id="platform">
          <div className={styles.frame}>
            <div className={styles.split}>
              <div>
                <p className={styles.label}>Product</p>
                <h2>
                  One place for the policy.{' '}
                  <span>The bot, the test and the record sit beside it.</span>
                </h2>
              </div>
              <p>
                Write a policy, publish it, then ask it the questions your customers will. You see
                the exact passage behind each answer before anyone else does.
              </p>
            </div>
            <ProductWindow />
            <div className={styles.captions}>
              <div>
                <h3>Knowledge</h3>
                <p>Plain Markdown, one topic per heading. Every version is kept.</p>
              </div>
              <div>
                <h3>Policy</h3>
                <p>A passage has to answer the question and still be in effect.</p>
              </div>
              <div>
                <h3>Playground</h3>
                <p>Test questions stay separate from real customer traffic.</p>
              </div>
            </div>
          </div>
        </section>
        <Seam />

        <section id="features">
          <div className={`${styles.frame} ${styles.pad}`}>
            <div className={styles.split} data-align="end">
              <div>
                <p className={styles.label}>Features</p>
                <h2>
                  Everything support needs. <span>Nothing made up.</span>
                </h2>
              </div>
              <TabLink href={start.href}>{start.label}</TabLink>
            </div>
            <LandingFeatures />
          </div>
        </section>

        <section id="how" className={styles.dark}>
          <div className={styles.center}>
            <p className={styles.label}>How it works</p>
            <h2>
              From scattered questions <span>to one steady answer</span>
            </h2>
            <p>Start with a single FAQ. A guided tour walks you through each screen.</p>
          </div>
          <div className={styles.flow} aria-hidden="true">
            <StitchCanvas pattern="flow" className={styles.fill} />
            {(['delivery', 'returns', 'hours', 'gifts', 'warranty', 'payments'] as const).map(
              (name) => (
                <span key={name} className={styles.tile}>
                  <PixelIcon name={name} size={24} />
                </span>
              ),
            )}
            {(['page', 'person', 'check', 'key'] as const).map((name) => (
              <span key={name} className={`${styles.tile} ${styles.lane}`}>
                <PixelIcon name={name} size={24} />
              </span>
            ))}
            <Astronaut className={styles.landed} />
          </div>
          <ol className={styles.steps}>
            <li>
              <Marks count={1} className={styles.marks} />
              <h3>Publish a policy</h3>
              <p>Paste your FAQ, review the draft and publish the version you trust.</p>
            </li>
            <li>
              <Marks count={2} className={styles.marks} />
              <h3>Test your bot</h3>
              <p>Ask one thing it knows and one it doesn’t. Check both outcomes.</p>
            </li>
            <li>
              <Marks count={3} className={styles.marks} />
              <h3>Connect your app</h3>
              <p>Copy a key to your backend and send the first real question.</p>
            </li>
          </ol>
        </section>

        <section id="integrate">
          <div className={`${styles.frame} ${styles.pad} ${styles.integrate}`}>
            <div>
              <p className={styles.label}>Integrate</p>
              <h2>
                One request from your backend. <span>Your login stays yours.</span>
              </h2>
              <p>
                You authenticate the customer. Axon returns an answer with its source, or a handoff
                for your own support flow. Retry with the same ID and it counts once.
              </p>
            </div>
            <div className={`${styles.code} ${styles.sewn}`}>
              <p>
                <PixelIcon name="page" size={16} /> server.js
              </p>
              <pre tabIndex={0} aria-label="Example Node.js request">
                <code>{REQUEST}</code>
              </pre>
            </div>
          </div>
        </section>
        <Seam />

        <section aria-labelledby="promise">
          <div className={styles.frame}>
            <div className={styles.promise}>
              <p className={styles.label}>Our promise</p>
              <h2 id="promise">
                If it isn’t in your policy, the bot won’t say it.{' '}
                <span>
                  It tells the customer it couldn’t verify an answer, and leaves the question to
                  someone who can.
                </span>
              </h2>
            </div>
            <div className={styles.proof}>
              <div>
                <span className={styles.face}>
                  <AstronautHelmet size={34} />
                </span>
                <p>
                  <b>Read-only by design</b>
                  It cannot issue refunds or change an order.
                </p>
              </div>
              <div>
                <p>An example week, question by question</p>
                <StitchPlot
                  cols={22}
                  rows={5}
                  tones={[
                    { color: '#d3b5fc', cells: QUESTIONS.slice(0, 86) },
                    { color: '#4d3a78', cells: QUESTIONS.slice(86) },
                  ]}
                />
                <p className={styles.legend}>
                  <span>86 answered from policy</span>
                  <span>24 handed to a person</span>
                </p>
                <small>Illustrative numbers, not a benchmark.</small>
              </div>
            </div>
          </div>
        </section>
        <Seam />

        <section id="run">
          <div className={`${styles.frame} ${styles.pad}`}>
            <div className={styles.center}>
              <p className={styles.label}>Self-hosted</p>
              <h2>
                Runs where you do. <span>On servers you control.</span>
              </h2>
              <p>Begin on a laptop and move to your own infrastructure when you’re ready.</p>
            </div>
            <div className={styles.setups}>
              {setups.map((setup) => (
                <article key={setup.name} className={styles.sewn} data-art={setup.art ?? 'loose'}>
                  <div className={styles.art} aria-hidden="true">
                    {setup.art ? (
                      <StitchCanvas pattern={setup.art} className={styles.fill} />
                    ) : (
                      <StitchPlot
                        cols={16}
                        rows={8}
                        className={styles.fill}
                        tones={[
                          {
                            color: '#8a5cd6',
                            cells: [
                              [4, 3],
                              [11, 2],
                              [8, 4],
                              [3, 5],
                              [12, 5],
                            ],
                          },
                        ]}
                      />
                    )}
                  </div>
                  <h3>
                    {setup.name} {setup.badge && <em>{setup.badge}</em>}
                  </h3>
                  <strong>{setup.size}</strong>
                  <p>{setup.note}</p>
                  <TabLink
                    href={setup.link.href}
                    tone={setup.art === 'ridge' ? 'cream' : 'lilac'}
                    arrow={setup.art === 'ridge' ? 'lilac' : 'pale'}
                    wide
                  >
                    {setup.link.label}
                  </TabLink>
                  <ul>
                    {setup.points.map((point) => (
                      <li key={point}>
                        <Check size={15} aria-hidden /> {point}
                      </li>
                    ))}
                  </ul>
                </article>
              ))}
            </div>
          </div>
        </section>
        <Seam />

        <section id="faq">
          <div className={`${styles.frame} ${styles.pad}`}>
            <div className={styles.center}>
              <p className={styles.label}>FAQ</p>
              <h2>
                Questions, answered. <span>From the source.</span>
              </h2>
            </div>
            <div className={styles.faq}>
              {FAQ.map((item, i) => (
                <details key={item.q} name="faq" open={i === 0}>
                  <summary>
                    {item.q} <Plus size={18} aria-hidden />
                  </summary>
                  <p>{item.a}</p>
                </details>
              ))}
            </div>
            <p className={styles.more}>
              Rather see it?{' '}
              <a href="#ask">
                Ask the example bot <ArrowRight size={14} aria-hidden />
              </a>
            </p>
          </div>
        </section>

        <section className={styles.closing}>
          <StitchCanvas pattern="moonrise" className={styles.fill} />
          <Astronaut asleep className={styles.resting} />
          <p className={styles.label}>Get started</p>
          <h2>
            Start with one FAQ. <br />
            Ask it something hard.
          </h2>
          <p>
            {signupOpen
              ? 'Publish it, test it, and see exactly what your customers would.'
              : 'New workspaces are by invitation for now.'}
          </p>
          <div className={styles.actions}>
            <TabLink href={start.href}>{start.label}</TabLink>
            <a href="#ask" className={styles.tab} data-tone="ghost">
              Try the example
            </a>
          </div>
        </section>
      </main>

      <footer className={styles.footer}>
        <div className={styles.columns}>
          <p>Customer support answers your app can cite.</p>
          <nav aria-label="Product">
            <h2 className={styles.label}>Product</h2>
            <a href="#platform">Playground</a>
            <a href="#features">Features</a>
            <a href="#how">How it works</a>
          </nav>
          <nav aria-label="Developers">
            <h2 className={styles.label}>Developers</h2>
            <a href="#integrate">Integrate</a>
            <a href="#run">Self-hosting</a>
            <a href="#faq">FAQ</a>
          </nav>
          <nav aria-label="Account">
            <h2 className={styles.label}>Account</h2>
            <Link href="/login">Sign in</Link>
            {signupOpen && <Link href="/signup">Create a workspace</Link>}
          </nav>
        </div>
        <div className={styles.credit}>
          <p>© 2026 Axon. All rights reserved.</p>
          <p>Made by Somil</p>
        </div>
        <StitchCanvas word="Axon" cell={9} className={styles.wordmark} />
      </footer>
    </div>
  )
}
