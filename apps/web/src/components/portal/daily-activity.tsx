'use client'
import { useEffect, useId, useRef, useState } from 'react'
import type { v1 } from '@axon/contracts'
import { activityPoints } from '@/lib/activity-chart'
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from '@/components/ui/table'

/** The SVG and exact daily table share the same persisted values, with keyboard-focusable points. */
export function DailyActivity({ rows }: { rows: v1.bots.Overview['daily'] }) {
  const id = useId()
  const [active, setActive] = useState<number | null>(null)
  const container = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(640)
  useEffect(() => {
    if (!container.current) return
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setWidth(Math.max(260, entry.contentRect.width))
    })
    observer.observe(container.current)
    return () => observer.disconnect()
  }, [])
  const geometry = activityPoints(rows, width)
  const point = active === null ? null : geometry.points[active]
  if (!rows.length)
    return <p className="text-muted-foreground text-sm">Daily activity is unavailable.</p>
  const ticks = [
    ...new Set([0, Math.ceil(geometry.max / 3), Math.ceil((geometry.max * 2) / 3), geometry.max]),
  ]
  return (
    <div ref={container} data-tour="overview-chart" className="min-w-0">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="text-muted-foreground flex items-center gap-2">
          <span className="bg-primary size-2 rounded-full" />
          Accepted messages · UTC
        </span>
        <span className="min-h-5 tabular-nums">
          {point
            ? point.day + ' · ' + point.messages + ' messages'
            : rows.every((row) => row.messages === 0)
              ? 'All daily counts are zero'
              : 'Hover, focus or tap a day'}
        </span>
      </div>
      <svg
        className="h-[224px] w-full"
        viewBox={'0 0 ' + width + ' 224'}
        role="img"
        aria-labelledby={id + '-title ' + id + '-description'}
      >
        <title id={id + '-title'}>Daily accepted messages</title>
        <desc id={id + '-description'}>
          UTC calendar dates. {rows.length} {rows.length === 1 ? 'day' : 'days'}. Exact values are
          available in the daily table below.
        </desc>
        <defs>
          <linearGradient id={id + '-area'} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--primary)" stopOpacity=".18" />
            <stop offset="100%" stopColor="var(--primary)" stopOpacity="0" />
          </linearGradient>
        </defs>
        {geometry.points.length > 1 && (
          <polygon
            points={
              geometry.points[0]!.x +
              ',' +
              geometry.bottom +
              ' ' +
              geometry.points.map((p) => p.x + ',' + p.y).join(' ') +
              ' ' +
              geometry.points.at(-1)!.x +
              ',' +
              geometry.bottom
            }
            fill={'url(#' + id + '-area)'}
          />
        )}
        {ticks.map((n) => {
          const y = geometry.bottom - (n / geometry.max) * (geometry.bottom - geometry.top)
          return (
            <g key={n}>
              <line
                x1={geometry.left}
                x2={geometry.right}
                y1={y}
                y2={y}
                stroke="currentColor"
                className="text-border"
                strokeOpacity={n ? 0.5 : 0.8}
              />
              <text
                x={geometry.left - 12}
                y={y + 4}
                textAnchor="end"
                fill="currentColor"
                className="fill-muted-foreground text-[11px]"
              >
                {n}
              </text>
            </g>
          )
        })}
        {geometry.points.length > 1 && (
          <polyline
            points={geometry.points.map((p) => p.x + ',' + p.y).join(' ')}
            fill="none"
            stroke="var(--primary)"
            strokeWidth="2.5"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        )}
        {point && (
          <line
            x1={point.x}
            x2={point.x}
            y1={geometry.top}
            y2={geometry.bottom}
            stroke="var(--primary)"
            strokeOpacity=".3"
            strokeDasharray="3 3"
          />
        )}
        {geometry.points.map((p, i) => (
          <g key={p.day}>
            <circle
              cx={p.x}
              cy={p.y}
              r={i === active ? 5 : geometry.points.length === 1 ? 4 : 3}
              fill="var(--primary)"
              stroke="var(--card)"
              strokeWidth="2"
            />
            <circle
              cx={p.x}
              cy={p.y}
              r="10"
              fill="transparent"
              tabIndex={0}
              role="img"
              aria-label={
                p.day +
                ' UTC, ' +
                p.messages +
                ' messages, ' +
                rows[i]!.integration +
                ' Integration, ' +
                rows[i]!.playground +
                ' Playground tests'
              }
              className="outline-none"
              onClick={() => setActive(i)}
              onFocus={() => setActive(i)}
              onBlur={() => setActive(null)}
              onMouseEnter={() => setActive(i)}
              onMouseLeave={() => setActive(null)}
            />
          </g>
        ))}
        {[
          ...new Set(
            width < 500
              ? [0, Math.floor((rows.length - 1) / 2), rows.length - 1]
              : [
                  0,
                  Math.round((rows.length - 1) / 4),
                  Math.round((rows.length - 1) / 2),
                  Math.round(((rows.length - 1) * 3) / 4),
                  rows.length - 1,
                ],
          ),
        ].map((index) => (
          <text
            key={index}
            x={geometry.points[index]!.x}
            y="210"
            textAnchor={
              rows.length === 1
                ? 'middle'
                : index === 0
                  ? 'start'
                  : index === rows.length - 1
                    ? 'end'
                    : 'middle'
            }
            fill="currentColor"
            className="fill-muted-foreground text-[11px]"
          >
            {rows[index]!.day.slice(5)}
          </text>
        ))}
      </svg>
      <details className="mt-3">
        <summary className="text-muted-foreground cursor-pointer text-xs">
          Read daily values · UTC
        </summary>
        <Table className="min-w-[640px] whitespace-nowrap">
          <TableHeader>
            <TableRow>
              {[
                'UTC date',
                'Messages',
                'Integration',
                'Playground',
                'Legacy',
                'Answered',
                'Handoffs',
                'Errors',
              ].map((label) => (
                <TableHead key={label}>{label}</TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.day}>
                <TableCell>{row.day}</TableCell>
                {[
                  row.messages,
                  row.integration,
                  row.playground,
                  row.legacy,
                  row.answered,
                  row.handoffs,
                  row.errors,
                ].map((n, i) => (
                  <TableCell key={i}>{n}</TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </details>
    </div>
  )
}
