import Link from 'next/link'
import Image from 'next/image'
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  Layers3,
  MessagesSquare,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardHeader, CardTitle } from '@/components/ui/card'
import { PixelWave } from './pixel-wave'
import styles from './landing.module.css'
import { TrazoIcon, type DrawingName } from './trazo-icon'

const features = [
  {
    sketch: 'conversation',
    title: 'One conversation',
    description: 'Keep customer messages, priority, and context together.',
    sample: ['OPEN', 'Payment / Order failed', 'HIGH'],
  },
  {
    sketch: 'spark',
    title: 'Intelligent triage',
    description: 'Identify intent, language, urgency, and repeat contacts.',
    sample: ['TRIAGE', 'payment_webhook_recovery', 'L0'],
  },
  {
    sketch: 'investigate',
    title: 'Real investigation',
    description: 'Read actual system records through governed tools.',
    sample: ['READ', 'get_payment', 'CAPTURED'],
  },
  {
    sketch: 'trace',
    title: 'Replayable traces',
    description: 'Follow the evidence behind every recommendation.',
    sample: ['TRACE', 'Input / Output / Evidence', '✓'],
  },
  {
    sketch: 'access',
    title: 'Scoped access',
    description: 'Tenant isolation, roles, and audited access to customer data.',
    sample: ['ACCESS', 'Workspace / Queue', 'SCOPED'],
  },
  {
    sketch: 'human',
    title: 'Human oversight',
    description: 'Start in shadow mode. Your team owns the next step.',
    sample: ['SHADOW', 'Recommendation only', 'L0'],
  },
]

/** Adapted from the user's Impulse landing, with axon content and its purple theme. */
export function Landing() {
  return (
    <div className="min-h-dvh overflow-x-clip bg-black text-white">
      <div className={`${styles.landing} relative min-h-screen bg-black antialiased`}>
        <a
          href="#main"
          className="bg-background fixed left-2 top-2 z-50 -translate-y-20 rounded p-3 focus:translate-y-0"
        >
          Skip to content
        </a>
        <PixelWave className={styles.pixelBanner} />
        <header className={`${styles.header} ${styles.homeHeader}`}>
          <div className="mx-auto flex h-[72px] max-w-[1120px] items-center justify-between gap-2 px-4 sm:px-5">
            <Link href="/" className={styles.brandLink} aria-label="axon home">
              <span className={styles.logo}>
                <TrazoIcon name="mark" size={25} color="#fff" />
              </span>
              <span className={`${styles.brandText} text-[17px] font-semibold tracking-tight`}>
                axon
              </span>
            </Link>
            <nav aria-label="Main navigation" className={styles.floatingNav}>
              <Button
                asChild
                variant="ghost"
                className={`${styles.floatingLink} ${styles.desktopNav}`}
              >
                <a href="#platform">Platform</a>
              </Button>
              <Button
                asChild
                variant="ghost"
                className={`${styles.floatingLink} ${styles.secondaryNav}`}
              >
                <a href="#control">Our approach</a>
              </Button>
              <Button asChild className={styles.navButton}>
                <Link href="/login">
                  Open workspace <ArrowUpRight size={14} />
                </Link>
              </Button>
            </nav>
          </div>
        </header>
        <main id="main">
          <section className={styles.hero}>
            <div className={styles.heroCopy}>
              <p className={`${styles.heroIntro} ${styles.serif}`}>
                An intelligent customer support workspace
              </p>
              <h1 className={styles.headline}>
                Your support,{' '}
                <span className={styles.headlineIcon} aria-hidden>
                  <TrazoIcon name="mark" size={25} color="#fff" />
                </span>{' '}
                in sync.
              </h1>
              <p className="mt-3 max-w-[48rem] text-pretty text-[15px] leading-7 text-zinc-400">
                Bring conversations, system evidence, and AI investigation into one workspace.
                Understand what happened, see the recommended next step, and keep a human in
                control.
              </p>
              <div className="mt-9 flex flex-wrap items-center gap-3">
                <Button asChild className={styles.primaryButton}>
                  <Link href="/login">
                    Open workspace <ArrowRight size={16} />
                  </Link>
                </Button>
                <Button asChild variant="outline" className={styles.secondaryButton}>
                  <a href="#workspace">
                    Inside the workspace <ArrowRight size={16} />
                  </a>
                </Button>
              </div>
            </div>
          </section>
          <section id="workspace" className={styles.showcase}>
            <h2 className="mb-8 text-[clamp(2rem,4vw,3rem)] font-semibold tracking-[-0.04em]">
              Inside the workspace
            </h2>
            <div className={styles.previewBorder}>
              <PixelWave className={styles.framePixels} variant="frame" />
              <Card className="overflow-hidden rounded-[17px] border-white/10 bg-[#0c0f16] text-white shadow-[0_40px_100px_-20px_rgba(0,0,0,0.7)]">
                <div className="flex h-10 items-center gap-2 border-b border-white/10 px-4">
                  <span className="size-2.5 rounded-full bg-[#ff5f57]" />
                  <span className="size-2.5 rounded-full bg-[#febc2e]" />
                  <span className="size-2.5 rounded-full bg-[#28c840]" />
                  <span className="mx-auto text-[11px] text-zinc-500">Support · Production</span>
                  <Badge variant="outline" className="text-[9px]">
                    Preview
                  </Badge>
                </div>
                <div className="grid md:grid-cols-[175px_1fr]">
                  <aside className="hidden flex-col border-r border-white/10 p-3 md:flex">
                    <p className="mb-4 px-2 text-[10px] font-semibold tracking-widest text-zinc-600">
                      WORKSPACE
                    </p>
                    {[
                      { icon: Layers3, name: 'Overview' },
                      { icon: MessagesSquare, name: 'Conversations' },
                      { icon: Activity, name: 'Run explorer' },
                      { icon: ShieldCheck, name: 'Approvals' },
                    ].map((item) => (
                      <div
                        key={item.name}
                        className={`mb-1 flex items-center gap-2 rounded-md px-2 py-2 text-xs ${item.name === 'Conversations' ? 'bg-primary/15 text-purple-200' : 'text-zinc-500'}`}
                      >
                        <item.icon size={13} />
                        {item.name}
                      </div>
                    ))}
                    <p className="mt-auto px-2 pt-12 font-mono text-[10px] text-zinc-600">
                      L0 / SHADOW MODE
                    </p>
                  </aside>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 p-4">
                      <div>
                        <p className="font-mono text-[9px] text-zinc-500">
                          PAYMENT / INVESTIGATION
                        </p>
                        <p className="mt-1 text-sm font-medium">
                          Payment received. Order still pending.
                        </p>
                      </div>
                      <Badge variant="info">READ ONLY</Badge>
                    </div>
                    <div className="grid gap-6 p-5 lg:grid-cols-2">
                      <div>
                        <p className="mb-3 font-mono text-[10px] text-zinc-600">CUSTOMER MESSAGE</p>
                        <p className="text-sm leading-7 text-zinc-300">
                          “My payment went through, but my order says it failed. Can you check?”
                        </p>
                        <div className="mt-7 rounded-lg border border-white/10 p-3">
                          <p className="text-[10px] text-zinc-500">RECOMMENDED ACTION</p>
                          <p className="mt-2 flex items-center gap-2 text-xs text-purple-300">
                            <Sparkles size={13} />
                            Retry the payment webhook
                          </p>
                          <p className="mt-2 text-[10px] text-zinc-500">
                            Recommendation only. No action executed.
                          </p>
                        </div>
                      </div>
                      <div className="space-y-5">
                        {[
                          ['Payment captured', 'Confirmed against the transaction ledger'],
                          ['Webhook delivery failed', 'Three delivery attempts returned 504'],
                          ['Root cause identified', 'Payment webhook failure'],
                        ].map(([title, detail], i) => (
                          <div key={title} className="flex gap-3">
                            <span className="flex size-6 shrink-0 items-center justify-center rounded-md border border-purple-400/20 bg-purple-400/10 font-mono text-[10px] text-purple-300">
                              {i + 1}
                            </span>
                            <div>
                              <p className="text-xs text-zinc-200">{title}</p>
                              <p className="mt-1 text-[11px] leading-5 text-zinc-500">{detail}</p>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              </Card>
            </div>
          </section>
          <section id="control" className={styles.controlSection}>
            <div className="mb-10 max-w-2xl">
              <p className="mb-5 text-sm text-zinc-500">A clearer way to work an issue</p>
              <h2 className="text-[clamp(2rem,4.5vw,3.25rem)] font-semibold leading-[1.08] tracking-[-0.04em]">
                Know what happened.
                <br />
                Decide what happens next.
              </h2>
            </div>
            <div className={styles.controlFrame}>
              <PixelWave className={styles.framePixels} variant="frame" />
              <div className={styles.controlBoard}>
                <div className={styles.controlRow}>
                  <div>
                    <span className={styles.controlNumber}>01</span>
                    <h3>Let the investigation do the legwork.</h3>
                    <p>
                      Payment records. Order history. Failed deliveries. axon checks the systems
                      behind the issue and puts the facts in one place.
                    </p>
                  </div>
                  <div className={styles.controlExample}>
                    <p className="mb-4 text-[10px] text-zinc-500">Example investigation</p>
                    {[
                      ['Payment', 'Captured in the ledger'],
                      ['Order', 'Still marked as failed'],
                      ['Webhook', 'Delivery failed after 3 attempts'],
                    ].map(([label, fact]) => (
                      <div
                        key={label}
                        className="flex items-start justify-between gap-5 border-b border-white/[0.07] py-3 text-xs last:border-0"
                      >
                        <span className="text-zinc-500">{label}</span>
                        <span className="text-right text-zinc-300">{fact}</span>
                      </div>
                    ))}
                  </div>
                </div>
                <div className={styles.controlRow}>
                  <div>
                    <span className={styles.controlNumber}>02</span>
                    <h3>Give your team a useful next step.</h3>
                    <p>
                      See the diagnosis, the records that support it, and anything still unknown.
                      Review the recommendation before deciding what happens next.
                    </p>
                  </div>
                  <div className={styles.controlHandoff}>
                    <TrazoIcon name="trace" size={52} className="mb-5" rotate={-8} />
                    <p className="text-sm text-zinc-200">Retry the payment webhook</p>
                    <p className="mt-3 text-xs leading-6 text-zinc-500">
                      The payment succeeded. The order never received the update.
                    </p>
                    <p className="mt-6 border-t border-white/[0.08] pt-4 text-[11px] text-purple-300">
                      A recommendation, ready for your review.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </section>
          <section id="platform" className={styles.featureSection}>
            <div className={styles.patternFrame}>
              <PixelWave className={styles.framePixels} variant="frame" />
              <div className={styles.featureInner}>
                <p className="mb-5 text-sm text-zinc-400">Everything in one workspace</p>
                <h2>Understand it. Trace it. Own it.</h2>
                <p className={styles.sectionIntro}>
                  From the first message to the recommended next step, keep the whole customer issue
                  connected.
                </p>
                <div className={styles.featureGrid}>
                  {features.map((feature) => (
                    <Card
                      key={feature.title}
                      className={`${styles.featureCard} rounded-none border-0 bg-transparent text-white shadow-none`}
                    >
                      <div className={styles.featureVisual}>
                        <TrazoIcon name={feature.sketch as DrawingName} size={64} rotate={-5} />
                        <div className={styles.sampleLine}>
                          {feature.sample.map((text) => (
                            <span key={text}>{text}</span>
                          ))}
                        </div>
                      </div>
                      <CardHeader className={styles.featureText}>
                        <CardTitle className="leading-6">{feature.title}</CardTitle>
                        <p>{feature.description}</p>
                      </CardHeader>
                    </Card>
                  ))}
                </div>
                <Button asChild variant="link" className={`${styles.textLink} h-auto p-0`}>
                  <Link href="/login">
                    Explore the workspace <ArrowUpRight size={15} />
                  </Link>
                </Button>
              </div>
            </div>
          </section>
          <section className={styles.setup}>
            <div className={styles.setupHeading}>
              <div>
                <p className={styles.kicker}>START WITH CLARITY</p>
                <h2>
                  Make support
                  <br />
                  feel connected.
                </h2>
              </div>
              <p>
                Your team already has the judgment. Give them the context and evidence to use it
                well.
              </p>
            </div>
            <div className={styles.setupColumns}>
              <div className={styles.steps}>
                {[
                  {
                    title: 'Bring the issue into focus',
                    text: 'Open a conversation to see the customer’s messages, priority, queue, and context together.',
                  },
                  {
                    title: 'Review the investigation',
                    text: 'Run shadow triage or investigation. Inspect the evidence and follow the recommended next step.',
                  },
                ].map((step, i) => (
                  <div key={step.title} className={styles.step}>
                    <span>{i + 1}</span>
                    <div>
                      <h3>{step.title}</h3>
                      <p>{step.text}</p>
                    </div>
                  </div>
                ))}
                <Button asChild variant="link" className={`${styles.textLink} h-auto p-0`}>
                  <Link href="/login">
                    Open your workspace <ArrowUpRight size={15} />
                  </Link>
                </Button>
              </div>
              <div className={styles.setupPreviewFrame}>
                <PixelWave className={styles.framePixels} variant="frame" />
                <Card className={`${styles.setupPreview} text-white`}>
                  <span className={styles.setupBadge}>YOUR SUPPORT WORKSPACE</span>
                  <div className={styles.setupTerminal}>
                    <p className="flex items-center gap-2">
                      <TrazoIcon name="investigate" size={21} />
                      axon / investigation
                    </p>
                    <p className="mt-5 flex items-center gap-2 text-purple-300">
                      <TrazoIcon name="check" size={18} />
                      Issue classified
                    </p>
                    <p className="mt-2 flex items-center gap-2 text-purple-300">
                      <TrazoIcon name="check" size={18} />
                      System evidence gathered
                    </p>
                    <p className="mt-2 flex items-center gap-2 text-purple-300">
                      <TrazoIcon name="check" size={18} />
                      Recommendation ready
                    </p>
                  </div>
                  <div className={styles.setupStatus}>
                    <span className={styles.statusDot} />
                    Clear context. Human control.
                  </div>
                  <p>No business action executes in shadow mode.</p>
                </Card>
              </div>
            </div>
          </section>
          <section className={styles.closing}>
            <div className={styles.closingContent}>
              <h2 className={styles.quote}>
                Good support starts
                <br />
                with understanding.
              </h2>
              <p className={styles.closingCaption}>A LITTLE CONTEXT FOR BETTER DECISIONS</p>
              <div className={styles.creator}>
                <span className={styles.creatorMark}>
                  <TrazoIcon name="mark" size={25} color="#fff" />
                </span>
                <div>
                  <strong>Built for the people who help people.</strong>
                  <small>Made by Somil</small>
                </div>
              </div>
              <p className={styles.closingNote}>
                Your workspace. Your policies. <span>Your control.</span>
              </p>
              <div className={styles.closingActions}>
                <Button asChild variant="ghost">
                  <a href="#platform">
                    Explore the platform <ArrowUpRight size={13} />
                  </a>
                </Button>
                <Button asChild variant="ghost">
                  <Link href="/login">
                    Sign in <ArrowUpRight size={13} />
                  </Link>
                </Button>
              </div>
            </div>
            <div className={styles.moonStage}>
              <Image
                src="/footer-moon.png"
                alt=""
                width={2172}
                height={724}
                sizes="(max-width: 1160px) 100vw, 1160px"
                className={styles.moonImage}
              />
              <Button asChild className={styles.moonAction}>
                <Link href="/login">
                  Start with axon <ArrowUpRight size={13} />
                </Link>
              </Button>
            </div>
          </section>
        </main>
      </div>
    </div>
  )
}
