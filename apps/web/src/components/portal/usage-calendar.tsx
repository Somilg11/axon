'use client'
import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { v1 } from '@axon/contracts'
import { calendarLayout, calendarMove } from '@/lib/usage-calendar'

type Entry = v1.bots.Activity['daily'][number]
const colors = [
  'var(--muted)',
  'color-mix(in oklch,var(--primary) 30%,var(--card))',
  'color-mix(in oklch,var(--primary) 50%,var(--card))',
  'color-mix(in oklch,var(--primary) 75%,var(--card))',
  'var(--primary)',
]
const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

/** In-tree UTC calendar. Only aggregate message counts reach the browser, with a single keyboard tab stop. */
export function UsageCalendar({ rows }: { rows: v1.bots.Activity['daily'] }) {
  const id = useId()
  const { offset, weeks, max, level } = calendarLayout(rows)
  const [focus, setFocus] = useState(rows.length - 1)
  const [tip, setTip] = useState<{ row: Entry; left: number; top: number } | null>(null)
  const rail = useRef<HTMLDivElement>(null)
  const buttons = useRef<Array<HTMLButtonElement | null>>([])
  useEffect(() => {
    if (rail.current) rail.current.scrollLeft = rail.current.scrollWidth
  }, [rows.length])
  useEffect(() => {
    const hide = () => setTip(null)
    window.addEventListener('resize', hide)
    window.addEventListener('scroll', hide, true)
    window.addEventListener('pointerdown', hide)
    return () => {
      window.removeEventListener('resize', hide)
      window.removeEventListener('scroll', hide, true)
      window.removeEventListener('pointerdown', hide)
    }
  }, [])
  function show(row: Entry, element: HTMLElement) {
    const rect = element.getBoundingClientRect()
    setTip({
      row,
      left: Math.max(12, Math.min(innerWidth - 236, rect.left - 100)),
      top: rect.top > 72 ? rect.top - 60 : rect.bottom + 12,
    })
  }
  const months = Array.from({ length: weeks }, (_, week) => {
    const first = Math.max(0, week * 7 - offset)
    const row = rows[first]
    const prev = rows[Math.max(0, first - 7)]
    return row && (week === 0 || row.day.slice(0, 7) !== prev?.day.slice(0, 7))
      ? new Intl.DateTimeFormat('en', { month: 'short', timeZone: 'UTC' }).format(
          new Date(row.day + 'T00:00:00Z'),
        )
      : ''
  })
  if (!rows.length)
    return <p className="text-muted-foreground text-sm">Activity dates are unavailable.</p>
  return (
    <div className="min-w-0" data-usage-calendar>
      <p id={id + '-help'} className="text-muted-foreground mb-3 text-xs leading-5">
        Accepted workspace messages · Playground and Integration · UTC. Hover, focus or tap a day.
        <span className="sr-only">
          Use arrow keys to explore. Home/End move along a weekday row. Ctrl+Home/End reach the
          first/last date.
        </span>
      </p>
      {!max && (
        <p className="mb-4 text-sm">
          No accepted messages in this window. Local answers and handoffs will appear here too.
        </p>
      )}
      <div
        ref={rail}
        className="max-w-full overflow-x-auto pb-3"
        aria-label="Scrollable activity calendar"
        data-calendar-rail
      >
        <div style={{ width: 48 + weeks * 24 }}>
          <div
            aria-hidden="true"
            className="text-muted-foreground mb-1 grid text-[10px]"
            style={{ gridTemplateColumns: `48px repeat(${weeks},24px)` }}
          >
            <span />
            {months.map((month, i) => (
              <span className="whitespace-nowrap" key={i}>
                {month}
              </span>
            ))}
          </div>
          <div
            role="grid"
            aria-label="Daily workspace accepted messages"
            aria-describedby={id + '-help'}
            aria-rowcount={7}
            aria-colcount={weeks + 1}
          >
            {weekdays.map((day, weekday) => (
              <div
                role="row"
                aria-rowindex={weekday + 1}
                key={day}
                className="grid h-6 items-center"
                style={{ gridTemplateColumns: `48px repeat(${weeks},24px)` }}
              >
                <span
                  role="rowheader"
                  aria-colindex={1}
                  className="bg-card text-muted-foreground sticky left-0 z-10 grid h-6 items-center text-[10px]"
                >
                  {weekday % 2 ? day : <span className="sr-only">{day}</span>}
                </span>
                {Array.from({ length: weeks }, (_, week) => {
                  const index = week * 7 + weekday - offset,
                    row = rows[index]
                  return (
                    <div
                      role="gridcell"
                      aria-colindex={week + 2}
                      key={week}
                      className="grid h-6 place-items-center"
                    >
                      {row && (
                        <button
                          ref={(el) => {
                            buttons.current[index] = el
                          }}
                          type="button"
                          data-day={row.day}
                          data-count={row.messages}
                          tabIndex={focus === index ? 0 : -1}
                          aria-label={row.day + ' UTC · ' + row.messages + ' accepted messages'}
                          aria-describedby={tip?.row.day === row.day ? id + '-tip' : undefined}
                          className="grid size-6 cursor-pointer place-items-center rounded-full outline-offset-1"
                          onFocus={(e) => {
                            setFocus(index)
                            show(row, e.currentTarget)
                          }}
                          onBlur={() => setTip(null)}
                          onMouseEnter={(e) => show(row, e.currentTarget)}
                          onMouseLeave={(e) => {
                            if (document.activeElement !== e.currentTarget) setTip(null)
                          }}
                          onClick={(e) => show(row, e.currentTarget)}
                          onKeyDown={(e) => {
                            if (e.key === 'Escape') {
                              setTip(null)
                              return
                            }
                            if (
                              ![
                                'ArrowRight',
                                'ArrowLeft',
                                'ArrowDown',
                                'ArrowUp',
                                'Home',
                                'End',
                              ].includes(e.key)
                            )
                              return
                            e.preventDefault()
                            const next = calendarMove(
                              index,
                              e.key,
                              rows.length,
                              offset,
                              e.ctrlKey || e.metaKey,
                            )
                            setFocus(next)
                            buttons.current[next]?.focus()
                          }}
                        >
                          <span
                            aria-hidden="true"
                            className="size-[22px] rounded-full border border-white/5"
                            style={{ background: colors[level(row.messages)] }}
                          />
                        </button>
                      )}
                    </div>
                  )
                })}
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="text-muted-foreground mt-3 flex flex-wrap items-center justify-between gap-3 text-[11px]">
        <span>
          {rows[0]!.day} – {rows.at(-1)!.day} · UTC
        </span>
        <div
          className="flex items-center gap-1.5"
          aria-label={'Intensity relative to the busiest day, ' + max + ' messages'}
        >
          <span>Less</span>
          {colors.map((color, i) => (
            <span
              key={i}
              className="size-[11px] rounded-full border border-white/5"
              style={{ background: color }}
            />
          ))}
          <span>More</span>
        </div>
      </div>
      {tip &&
        createPortal(
          <div
            id={id + '-tip'}
            role="tooltip"
            className="border-border bg-popover text-popover-foreground pointer-events-none fixed z-[100] w-56 rounded-md border px-3 py-2 text-xs shadow-lg"
            style={{ left: tip.left, top: tip.top }}
          >
            <p className="font-medium">
              {tip.row.messages} accepted {tip.row.messages === 1 ? 'message' : 'messages'}
            </p>
            <p className="text-muted-foreground mt-1">{tip.row.day} · UTC</p>
          </div>,
          document.body,
        )}
    </div>
  )
}
