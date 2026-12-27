'use client'
import { useEffect, useId, useRef, useState } from 'react'
import type { v1 } from '@axon/contracts'
import { activityPoints } from '@/lib/activity-chart'
import {
  Table,
  TableHeader,
  TableRow,
  TableHead,
  TableBody,
  TableCell,
} from '@/components/ui/table'

/** Stack mutually exclusive saved outcomes. Recorded errors overlap outcomes and appear on a separate rail. */
export function DailyBars({ rows }: { rows: v1.bots.Analytics['daily'] }) {
  const id = useId(),
    container = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(640),
    [active, setActive] = useState<number | null>(null)
  useEffect(() => {
    if (!container.current) return
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setWidth(Math.max(260, entry.contentRect.width))
    })
    observer.observe(container.current)
    return () => observer.disconnect()
  }, [])
  if (!rows.length)
    return (
      <p className="text-muted-foreground min-h-[224px] text-sm">Daily values are unavailable.</p>
    )
  const g = activityPoints(rows, width),
    barWidth = Math.min(36, ((g.right - g.left) / Math.max(1, rows.length)) * 0.6)
  const point = active === null ? undefined : rows[active]
  return (
    <div ref={container} className="min-w-0" data-daily-bars>
      <div className="mb-3 flex min-h-[68px] flex-wrap items-center justify-between gap-2 text-xs sm:min-h-10">
        <div className="flex flex-wrap gap-3">
          <span className="flex items-center gap-1.5">
            <i className="bg-(--quoted) size-2 rounded-sm" />
            Answered
          </span>
          <span className="flex items-center gap-1.5">
            <i className="bg-(--handoff) size-2 rounded-sm" />
            Handed off
          </span>
          <span className="text-muted-foreground flex items-center gap-1.5">
            <i className="bg-(--destructive) size-2 rounded-full" />
            Errors · overlap outcomes
          </span>
        </div>
        <span className="text-muted-foreground tabular-nums" role="status">
          {point
            ? point.day + ' UTC · ' + point.messages + ' accepted · ' + point.errors + ' errors'
            : rows.every((row) => !row.messages)
              ? 'No accepted messages in this window'
              : 'Hover, focus or tap a day'}
        </span>
      </div>
      <svg
        className="h-[224px] w-full"
        viewBox={'0 0 ' + width + ' 224'}
        role="img"
        aria-labelledby={id + '-title'}
      >
        <title id={id + '-title'}>
          Daily bot messages · UTC. Errors are separate and may overlap either outcome.
        </title>
        {[...new Set([0, Math.ceil(g.max / 2), g.max])].map((n) => (
          <g key={n}>
            <line
              x1={g.left}
              x2={g.right}
              y1={g.bottom - (n / g.max) * (g.bottom - g.top)}
              y2={g.bottom - (n / g.max) * (g.bottom - g.top)}
              stroke="var(--border)"
              strokeOpacity=".6"
            />
            <text
              x={g.left - 12}
              y={g.bottom - (n / g.max) * (g.bottom - g.top) + 4}
              textAnchor="end"
              fill="var(--muted-foreground)"
              fontSize="11"
            >
              {n}
            </text>
          </g>
        ))}
        {g.points.map((p, i) => {
          const row = rows[i]!,
            unit = (g.bottom - g.top) / g.max
          const answered = row.answered * unit,
            handoffs = row.handoffs * unit,
            other = Math.max(0, row.messages - row.answered - row.handoffs) * unit
          return (
            <g key={p.day} data-bar-day={row.day} data-messages={row.messages}>
              <rect
                x={p.x - barWidth / 2}
                y={g.bottom - answered}
                width={barWidth}
                height={answered}
                fill="var(--quoted)"
              />
              <rect
                x={p.x - barWidth / 2}
                y={g.bottom - answered - handoffs}
                width={barWidth}
                height={handoffs}
                fill="var(--handoff)"
              />
              {other > 0 && (
                <rect
                  x={p.x - barWidth / 2}
                  y={p.y}
                  width={barWidth}
                  height={other}
                  fill="var(--muted-foreground)"
                />
              )}
              {row.errors > 0 && <circle cx={p.x} cy={193} r={3.5} fill="var(--destructive)" />}
              <rect
                x={p.x - Math.max(barWidth, 12) / 2}
                y={g.top}
                width={Math.max(barWidth, 12)}
                height={184}
                fill="transparent"
                tabIndex={0}
                role="img"
                aria-label={
                  row.day +
                  ' UTC, ' +
                  row.messages +
                  ' accepted messages, ' +
                  row.answered +
                  ' answered, ' +
                  row.handoffs +
                  ' handed off, ' +
                  row.errors +
                  ' overlapping errors'
                }
                onFocus={() => setActive(i)}
                onBlur={() => setActive(null)}
                onMouseEnter={() => setActive(i)}
                onMouseLeave={() => setActive(null)}
                onClick={() => setActive(i)}
                className="outline-none"
              />
            </g>
          )
        })}
        {[...new Set([0, Math.floor((rows.length - 1) / 2), rows.length - 1])]
          .filter((i) => i >= 0)
          .map((i) => (
            <text
              key={i}
              x={g.points[i]!.x}
              y="219"
              textAnchor={
                rows.length === 1
                  ? 'middle'
                  : i === 0
                    ? 'start'
                    : i === rows.length - 1
                      ? 'end'
                      : 'middle'
              }
              fill="var(--muted-foreground)"
              fontSize="11"
            >
              {rows[i]!.day.slice(5)}
            </text>
          ))}
      </svg>
      <details className="mt-3">
        <summary className="text-muted-foreground cursor-pointer text-xs">
          Exact daily values · UTC
        </summary>
        <Table className="min-w-[500px] whitespace-nowrap">
          <TableHeader>
            <TableRow>
              {['UTC date', 'Accepted', 'Answered', 'Handed off', 'Errors · overlap'].map(
                (label) => (
                  <TableHead key={label}>{label}</TableHead>
                ),
              )}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.day}>
                {[row.day, row.messages, row.answered, row.handoffs, row.errors].map((value, i) => (
                  <TableCell key={i}>{value}</TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </details>
    </div>
  )
}
