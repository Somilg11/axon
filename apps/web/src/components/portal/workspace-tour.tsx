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
import { StarBot } from '@/components/ui/star-bot'
import { tourPosition } from '@/lib/tour-position'
import { tourSteps } from '@/lib/tour-steps'
import workspace from './workspace.module.css'
import styles from './tour.module.css'

const SEEN = 'axon:tour-seen'
/** Storage can be blocked. The tour then stays available from its button. */
function firstVisit() {
  try {
    return localStorage.getItem(SEEN) === null
  } catch {
    return false
  }
}
function markSeen() {
  try {
    localStorage.setItem(SEEN, '1')
  } catch {
    // Nothing to remember it with; not worth interrupting anyone.
  }
}

const Context = createContext<(() => void) | null>(null)
export function TourLauncher({
  label = 'Guide',
  variant = 'outline',
}: {
  label?: string
  variant?: ButtonProps['variant']
}) {
  const start = useContext(Context)
  return (
    <Button data-tour-launcher data-tour="guide" variant={variant} onClick={() => start?.()}>
      <StarBot size={20} className="!size-5" /> {label}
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
  const steps = tourSteps(bot)
  const step = steps[index]!
  function start() {
    restore.current =
      document.activeElement instanceof HTMLElement && document.activeElement !== document.body
        ? document.activeElement
        : document.querySelector<HTMLElement>('[data-tour-launcher]')
    markSeen()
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
    } else if (pathname === '/dashboard' && firstVisit()) start()
  }, [search, router, pathname])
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
      const target = step.target && document.querySelector(step.target)
      if (!target) return
      if (!scrolled) {
        const tall = target.getBoundingClientRect().height > innerHeight * 0.55
        // Leave room under the sticky header when the feature is taller than half the screen.
        if (tall) {
          scrollTo(0, scrollY + target.getBoundingClientRect().top - 72)
        } else target.scrollIntoView({ block: 'center', behavior: 'auto' })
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
    width: Math.min(380, viewport.width - 32),
    height: cardHeight,
  })
  if (!step.target) placement.top = Math.max(60, (viewport.height - cardHeight) / 2)
  // The mascot stands on the card, so keep its head on screen.
  placement.top = Math.max(52, placement.top)
  // Even-odd: the outer rectangle dims the page, the inner one is left clear.
  const hole = rect
    ? `path(evenodd, 'M0 0H${viewport.width}V${viewport.height}H0ZM${rect.left} ${rect.top}h${rect.width}v${rect.height}h${-rect.width}Z')`
    : undefined
  function next() {
    if (index === steps.length - 1) return close()
    setRect(null)
    setIndex(index + 1)
  }
  function back() {
    if (!index) return
    setRect(null)
    setIndex(index - 1)
  }
  return (
    <Context.Provider value={start}>
      {children}
      {open &&
        createPortal(
          <div ref={setHost} data-tour-layer className={styles.layer}>
            <div aria-hidden="true" className={styles.dim} style={{ clipPath: hole }} />
            {rect && <div aria-hidden="true" className={styles.ring} style={rect} />}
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
            overlayClassName="pointer-events-auto z-10 bg-transparent"
            className={`${workspace.overlay} ${styles.card} pointer-events-auto z-20`}
            onKeyDown={(event) => {
              if (event.key === 'ArrowRight') next()
              if (event.key === 'ArrowLeft') back()
            }}
            style={{
              left: placement.left,
              top: placement.top,
              width: placement.width,
              maxWidth: placement.width,
              transform: 'none',
              translate: 'none',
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
            <div className={styles.top}>
              <StarBot size={84} mood={step.mood} className={styles.bot} />
              <div className={styles.dots} aria-hidden="true">
                {steps.map((_, i) => (
                  <i key={i} data-done={i <= index || undefined} />
                ))}
              </div>
            </div>
            <DialogHeader>
              <span className="sr-only">
                Step {index + 1} of {steps.length}
              </span>
              <DialogTitle className="text-xl tracking-tight">{step.title}</DialogTitle>
              <DialogDescription
                className="overflow-y-auto text-[14px] leading-6"
                style={{ maxHeight: viewport.height < 600 ? 84 : 200 }}
              >
                {step.text}
              </DialogDescription>
            </DialogHeader>
            {step.tip && viewport.height >= 600 && <p className={styles.tip}>{step.tip}</p>}
            {step.target && !rect && (
              <p className="text-muted-foreground text-xs">
                {bots.error
                  ? 'This feature is unavailable with your access. You can continue.'
                  : 'Opening this screen…'}
              </p>
            )}
            <div className="flex items-center justify-between gap-2">
              <Button variant="ghost" size="sm" onClick={close}>
                Skip
              </Button>
              <div className="flex gap-2">
                {index > 0 && (
                  <Button variant="outline" size="sm" onClick={back}>
                    Back
                  </Button>
                )}
                <Button size="sm" onClick={next}>
                  {index === 0 ? 'Show me' : index === steps.length - 1 ? 'Finish' : 'Next'}
                </Button>
              </div>
            </div>
          </DialogContent>
        )}
      </Dialog>
    </Context.Provider>
  )
}
