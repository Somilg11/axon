'use client'
import Link from 'next/link'
import type { v1 } from '@axon/contracts'
import {
  CheckCircle2,
  ArrowUpRight,
  BookOpen,
  Bot,
  MessageSquare,
  KeyRound,
  ChartNoAxesColumn,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { useData } from './data'
import { DataError, ListSkeleton } from './states'
import { PageHeading } from './page-heading'

export function GetStarted() {
  const { data, error, reload } = useData<v1.bots.Overview>('/bots/overview?days=7')
  const p = data?.progress
  const steps = [
    {
      title: 'Publish your support FAQ',
      Icon: BookOpen,
      done: Boolean(p?.policies),
      status: p?.policies ? p.policies + ' published versions' : 'No published knowledge yet',
      text: 'Add a customer-safe FAQ with one topic per Markdown heading. Save a draft, review the full text, then publish an effective version.',
      href: '/knowledge',
      action: 'Open knowledge',
    },
    {
      title: 'Create and configure your bot',
      Icon: Bot,
      done: Boolean(p?.bots),
      status: p?.bots ? p.bots + ' bots configured' : 'No bot created yet',
      text: 'Give it a name, select a reply style and pin the published policy it can quote. Update that selection when you publish a new version.',
      href: '/bots',
      action: 'Open bots',
    },
    {
      title: 'Test an answer and a handoff',
      Icon: MessageSquare,
      done: Boolean(p?.testAnswers && p?.testHandoffs),
      status: p ? p.testAnswers + ' answered tests · ' + p.testHandoffs + ' handoff tests' : '',
      text: 'Open Playground. Ask a question supported by your FAQ, then an unsupported question. Review the exact source citation and the handoff reason. These are test messages.',
      href: '/bots',
      action: 'Open Playground',
    },
    {
      title: 'Connect your business backend',
      Icon: KeyRound,
      done: Boolean(p?.integration),
      status: p?.integration
        ? p.integration + ' accepted integration messages'
        : p?.activeKeys
          ? 'Key issued · no accepted integration traffic'
          : 'No active key or accepted integration traffic',
      text: 'In Integration, confirm your password and copy a server key once. Keep it on your authenticated backend. Send the customer, session, message UUID and question to /v1/chat. Your app renders the answer or routes the handoff.',
      href: '/bots',
      action: 'Open integration',
    },
    {
      title: 'Review outcomes and usage',
      Icon: ChartNoAxesColumn,
      done: false,
      status: 'Review at any time',
      text: 'Overview separates Integration traffic and Playground tests. Open a bot’s Usage for conversation details, citations and model attempts. Unknown token use and provider costs remain unavailable.',
      href: '/dashboard',
      action: 'Open Overview',
    },
  ] as const
  return (
    <div className="workspace-page max-w-5xl space-y-4">
      <PageHeading
        title="Get started"
        description="Publish knowledge, test your bot, and connect your app."
        action={
          <Button asChild>
            <Link href="/knowledge">
              Add a policy <ArrowUpRight size={14} />
            </Link>
          </Button>
        }
      />
      <section className="surface p-4">
        <h2 className="font-medium">What Axon provides</h2>
        <p className="text-muted-foreground mt-2 text-sm leading-6">
          Your business publishes a FAQ and chooses the version a bot may use. Customers ask through
          your backend and see a cited answer or an honest handoff in your app. Playground runs the
          same bot path using test traffic.
        </p>
        <p className="text-muted-foreground mt-2 text-xs leading-5">
          The local mode uses extractive retrieval. It does not send replies to real customers,
          process refunds, change orders or create helpdesk tickets. Your backend authenticates each
          customer. Provider credentials and integration keys are separate.
        </p>
      </section>
      {error ? (
        <DataError message={error} retry={reload} />
      ) : !p ? (
        <ListSkeleton />
      ) : (
        <>
          <p className="text-muted-foreground text-xs">
            Progress reflects all-time records in this workspace, across its bots. A key alone does
            not confirm a working integration.
          </p>
          <ol className="space-y-3">
            {steps.map((step, i) => (
              <li key={step.title} className="surface flex gap-3 p-4">
                <div className="border-border text-muted-foreground mt-0.5 grid size-7 shrink-0 place-items-center rounded border">
                  {step.done ? (
                    <CheckCircle2 size={15} className="text-emerald-300" />
                  ) : step.Icon ? (
                    <step.Icon size={14} />
                  ) : (
                    i + 1
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="font-medium">
                      {i + 1}. {step.title}
                    </h2>
                    <Badge variant={step.done ? 'success' : 'outline'}>{step.status}</Badge>
                  </div>
                  <p className="text-muted-foreground mt-2 max-w-2xl text-sm leading-6">
                    {step.text}
                  </p>
                  <Button asChild variant="outline" size="sm" className="mt-3">
                    <Link href={step.href}>
                      {step.action}
                      <ArrowUpRight size={13} />
                    </Link>
                  </Button>
                </div>
              </li>
            ))}
          </ol>
        </>
      )}
      <section className="surface text-muted-foreground p-4 text-xs leading-6">
        <h2 className="text-foreground font-medium">A first local test</h2>
        <p>
          Publish “Pickup is available at the front desk.” Ask “Pickup?” in Playground. Then ask “Is
          parking free?” and check that it hands off. Open Integration’s server request example to
          connect your app. For the runnable local customer example, follow docs/demo.md in the
          repository.
        </p>
      </section>
    </div>
  )
}
