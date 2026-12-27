'use client'
import { useState } from 'react'
import Link from 'next/link'
import type { v1 } from '@axon/contracts'
import { Check, ChevronDown } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { StarBot } from '@/components/ui/star-bot'
import styles from './get-started.module.css'

/** Onboarding checklist. A step is done only when saved records prove it. */
export function SetupGuide({ progress: p }: { progress: v1.bots.Overview['progress'] }) {
  const steps = [
    {
      title: 'Publish your support FAQ',
      text: 'One topic per Markdown heading. Save a draft, review it, then publish.',
      done: p.policies > 0,
      href: '/knowledge',
      action: 'Open knowledge',
    },
    {
      title: 'Create your bot',
      text: 'Give it a name, a reply style and the published policy it may quote.',
      done: p.bots > 0,
      href: '/bots',
      action: 'Open bots',
    },
    {
      title: 'Test an answer and a handoff',
      text: 'In Playground, ask one question your FAQ covers and one it doesn’t.',
      done: p.testAnswers > 0 && p.testHandoffs > 0,
      href: '/bots',
      action: 'Choose a bot to test',
    },
    {
      title: 'Connect your backend',
      text: 'Create a server key under Integration and send a real question to /v1/chat.',
      done: p.integration > 0,
      href: '/bots',
      action: 'Choose a bot to connect',
    },
  ] as const
  const done = steps.filter((step) => step.done).length
  const next = steps.findIndex((step) => !step.done)
  const [open, setOpen] = useState(next)
  const [showSteps, setShowSteps] = useState(next >= 0)
  return (
    <section
      data-tour="setup-guide"
      className={styles.guide}
      data-compact={!showSteps || undefined}
    >
      <header>
        <StarBot size={62} mood={next < 0 ? 'wow' : 'happy'} />
        <div>
          <h2>{next < 0 ? 'Your bot is live!' : 'Get your bot live'}</h2>
          <p>
            {done} of {steps.length} steps done
          </p>
          <progress max={steps.length} value={done} aria-label="Setup progress" />
        </div>
        {next < 0 && (
          <Button
            variant="outline"
            size="sm"
            aria-expanded={showSteps}
            onClick={() => setShowSteps(!showSteps)}
          >
            {showSteps ? 'Hide steps' : 'Show steps'}
          </Button>
        )}
      </header>
      {showSteps && (
        <ol>
          {steps.map((step, i) => (
            <li key={step.title} data-done={step.done || undefined}>
              <button
                type="button"
                aria-expanded={open === i}
                onClick={() => setOpen(open === i ? -1 : i)}
              >
                <span>{step.done ? <Check size={13} aria-label="Done" /> : i + 1}</span>
                <b>{step.title}</b>
                <ChevronDown size={15} aria-hidden />
              </button>
              {open === i && (
                <div>
                  <p>{step.text}</p>
                  <Button asChild size="sm" variant={step.done ? 'outline' : 'default'}>
                    <Link href={step.href}>{step.action}</Link>
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}
