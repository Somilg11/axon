'use client'
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import type { v1 } from '@axon/contracts'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog'
import { Button, type ButtonProps } from '@/components/ui/button'
import { useData } from './data'
import { botPath } from '@/lib/bot-routes'
import styles from './workspace.module.css'
import { tourPosition } from '@/lib/tour-position'

const Context = createContext<(() => void) | null>(null)
export function TourLauncher({
  label = 'Take a tour',
  variant = 'outline',
}: {
  label?: string
  variant?: ButtonProps['variant']
}) {
  const start = useContext(Context)
  return (
    <Button data-tour-launcher variant={variant} onClick={() => start?.()}>
      {label}
    </Button>
  )
}
type Rect = { left: number; top: number; width: number; height: number }
export function WorkspaceTour({ children }: { children: ReactNode }) {
  const router = useRouter(),
    pathname = usePathname(),
    search = useSearchParams()
  const [open, setOpen] = useState(false),
    [index, setIndex] = useState(0),
    [rect, setRect] = useState<Rect | null>(null)
  const [viewport, setViewport] = useState({ width: 1000, height: 800 })
  const [host, setHost] = useState<HTMLDivElement | null>(null)
  const [cardHeight, setCardHeight] = useState(270)
  const cardRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open || !host || !cardRef.current) return
    const measure = () => {
      const height = cardRef.current?.getBoundingClientRect().height
      if (height) setCardHeight((old) => (Math.abs(old - height) > 1 ? height : old))
    }
    const observer = new ResizeObserver(measure)
    observer.observe(cardRef.current)
    measure()
    return () => observer.disconnect()
  }, [open, host])
  const restore = useRef<HTMLElement | null>(null)
  const bots = useData<{ data: v1.bots.Bot[] }>(open ? '/bots' : null)
  const bot = bots.data?.data[0]
  const steps = [
    {
      title: 'Your workspace at a glance',
      text: 'Overview uses saved bot messages. Read accepted, answered, handed-off and error counts, with exact UTC values below the line chart.',
      path: '/dashboard',
      target: '[data-tour="overview-chart"]',
    },
    {
      title: 'Publish your support knowledge',
      text: 'Add a customer-safe FAQ, save a draft, review its full text and publish it. Each topic should have its own Markdown heading. The tour never submits this form.',
      path: '/knowledge',
      target: '[data-tour="add-policy"]',
    },
    {
      title: 'Create or choose a bot',
      text: bot
        ? 'Choose a bot card to open its dedicated workspace. Configure its reply style and published policy from the header sheet.'
        : 'A new workspace starts with your published FAQ. Then use New bot to choose its name, reply style and policy. No bot is invented for this tour.',
      path: '/bots',
      target: bot ? '[data-tour="bot-card"]' : '[data-tour="bot-empty"]',
    },
    {
      title: 'Test an answer and a handoff',
      text: bot
        ? 'Playground uses the saved bot configuration with test traffic. Ask a supported question, then an unsupported one. Review the citation or handoff reason. No customer action is executed.'
        : 'After creating a bot, its Playground lets you test supported and unsupported questions. For now, your real catalog remains visible.',
      path: bot ? botPath(bot.id, 'playground') : '/bots',
      target: bot ? '[data-tour="chat-composer"]' : '[data-tour="bots-catalog"]',
    },
    {
      title: 'Connect from your backend',
      text: bot
        ? 'Issue a server key with password confirmation. Keep it on your authenticated backend, separate from provider credentials. Your server sends /v1/chat requests and renders the answer or routes the handoff. The tour never issues a key.'
        : 'Once a bot exists, open its Integration page for the protected key flow and server request example. Your backend authenticates each customer.',
      path: bot ? botPath(bot.id, 'integration') : '/bots',
      target: bot ? '[data-tour="integration-key"]' : '[data-tour="bots-catalog"]',
    },
    {
      title: 'Review usage and replay anytime',
      text: bot
        ? 'Usage separates customer questions, test messages and model attempts for this bot. Missing token counts or prices stay unavailable. Axon does not charge subscriptions or execute refunds. Replay this tour from Overview anytime.'
        : 'Overview stays truthful with no traffic. After connecting a bot, its Usage page shows accepted messages and outcomes. You can replay the tour from Overview whenever you need it.',
      path: bot ? botPath(bot.id, 'usage') : '/dashboard',
      target: bot ? '[data-tour="bot-usage"]' : '[data-tour="overview-chart"]',
    },
  ] as const
  const step = steps[index]!
  function start() {
    restore.current =
      document.activeElement instanceof HTMLElement && document.activeElement !== document.body
        ? document.activeElement
        : document.querySelector<HTMLElement>('[data-tour-launcher]')
    setIndex(0)
    setRect(null)
    setOpen(true)
  }
  function close() {
    setOpen(false)
    setRect(null)
  }
  useEffect(() => {
    if (search.get('tour') === '1') {
      start()
      router.replace('/dashboard', { scroll: false })
    }
  }, [search, router])
  useEffect(() => {
    if (open && pathname !== step.path) router.push(step.path)
  }, [open, pathname, step.path, router])
  useEffect(() => {
    if (!open) return
    setRect(null)
    let frame = 0,
      scrolled = false
    const measure = () => {
      setViewport({ width: innerWidth, height: innerHeight })
      if (pathname !== step.path) return
      const target = document.querySelector(step.target)
      if (!target) return
      if (!scrolled) {
        target.scrollIntoView({ block: 'center', behavior: 'auto' })
        scrolled = true
      }
      const r = target.getBoundingClientRect(),
        left = Math.max(8, r.left - 6),
        top = Math.max(8, r.top - 6)
      setRect({
        left,
        top,
        width: Math.min(r.width + 12, innerWidth - left - 8),
        height: Math.min(r.height + 12, innerHeight - top - 8),
      })
    }
    const schedule = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(measure)
    }
    const observer = new MutationObserver(schedule)
    observer.observe(document.body, { childList: true, subtree: true })
    window.addEventListener('resize', schedule)
    window.addEventListener('scroll', schedule, true)
    schedule()
    return () => {
      observer.disconnect()
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', schedule)
      window.removeEventListener('scroll', schedule, true)
    }
  }, [open, index, pathname, step.path, step.target])
  const placement = tourPosition(rect, viewport, {
    width: Math.min(360, viewport.width - 32),
    height: cardHeight,
  })
  return (
    <Context.Provider value={start}>
      {children}
      {open &&
        createPortal(
          <div
            ref={setHost}
            data-tour-layer
            className="pointer-events-none fixed inset-0 isolate z-[200]"
          >
            {rect && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute z-0 rounded-lg border border-violet-300/70"
                style={{ ...rect, boxShadow: '0 0 0 9999px rgba(0,0,0,.78)' }}
              />
            )}
          </div>,
          document.body,
        )}
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!next) close()
        }}
      >
        {host && (
          <DialogContent
            ref={cardRef}
            portalContainer={host}
            data-tour-card
            data-placement={placement.mode}
            showCloseButton={false}
            overlayClassName={
              rect
                ? 'pointer-events-auto z-10 bg-transparent'
                : 'pointer-events-auto z-10 bg-black/75'
            }
            className={
              styles.overlay +
              ' pointer-events-auto z-20 max-h-[calc(100dvh-32px)] overflow-y-auto p-4'
            }
            style={{
              left: placement.left,
              top: placement.top,
              width: placement.width,
              maxWidth: placement.width,
              transform: 'none',
              translate: 'none',
              backgroundColor: 'var(--card, #202023)',
            }}
            onCloseAutoFocus={(event) => {
              event.preventDefault()
              const element = restore.current?.isConnected
                ? restore.current
                : (document.querySelector<HTMLElement>('[data-tour-launcher]') ??
                  document.querySelector<HTMLElement>('aside a'))
              element?.focus()
            }}
          >
            <DialogHeader>
              <span className="text-muted-foreground text-xs">
                Axon tour · {index + 1} of {steps.length}
              </span>
              <DialogTitle>{step.title}</DialogTitle>
              <DialogDescription
                className="overflow-y-auto text-[13px] leading-5"
                style={{ maxHeight: viewport.height < 600 ? 72 : 168 }}
              >
                {step.text}
              </DialogDescription>
            </DialogHeader>
            {!rect && (
              <p className="text-muted-foreground text-xs">
                {bots.error
                  ? 'This feature is unavailable with the current access. You can continue or dismiss the tour.'
                  : 'Opening the real feature… You can continue or dismiss anytime.'}
              </p>
            )}
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <Button variant="ghost" size="sm" onClick={close}>
                Skip tour
              </Button>
              <div className="flex gap-2">
                {index > 0 && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setRect(null)
                      setIndex((n) => n - 1)
                    }}
                  >
                    Back
                  </Button>
                )}
                {index === steps.length - 1 && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setRect(null)
                      setIndex(0)
                    }}
                  >
                    Replay
                  </Button>
                )}
                <Button
                  size="sm"
                  onClick={() => {
                    if (index === steps.length - 1) close()
                    else {
                      setRect(null)
                      setIndex((n) => n + 1)
                    }
                  }}
                >
                  {index === steps.length - 1 ? 'Finish' : 'Next'}
                </Button>
              </div>
            </div>
          </DialogContent>
        )}
      </Dialog>
    </Context.Provider>
  )
}
