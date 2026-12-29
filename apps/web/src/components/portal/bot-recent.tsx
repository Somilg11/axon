'use client'
import type { v1 } from '@axon/contracts'
import { useData } from './data'
import { DataError, ListSkeleton } from './states'
import { CitedAnswer } from '@/components/kit/cited-answer'
import { Badge } from '@/components/ui/badge'

/** Saved transcript data is fetched only when an operator opens its authorized inspector. */
export function BotRecent({
  path,
  days,
  from,
  through,
}: {
  path: string
  days: number
  from: string
  through: string
}) {
  const report = useData<v1.bots.Report>(path + '/report?days=' + days + '&window=utc')
  if (report.error) return <DataError message={report.error} retry={report.reload} />
  if (!report.data) return <ListSkeleton />
  const rows = report.data.recent.filter((row) => row.at >= from && row.at < through)
  return (
    <div className="mt-4 space-y-3">
      <p className="text-muted-foreground text-xs">
        Latest 50 saved messages in the selected UTC window. No action is executed from this view.
      </p>
      {!rows.length && (
        <p className="text-muted-foreground py-8 text-sm">No saved messages in this window.</p>
      )}
      {rows.map((row) => (
        <article key={row.id} className="surface p-4 text-sm [overflow-wrap:anywhere]">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
            <Badge variant="outline">
              {row.source === 'Playground' ? 'Playground · test' : row.source}
            </Badge>
            <time dateTime={row.at} className="text-muted-foreground">
              {row.at.slice(0, 16).replace('T', ' ')} UTC
            </time>
          </div>
          <p className="font-medium">{row.question}</p>
          <CitedAnswer result={row.result} />
          <details className="mt-3 text-xs">
            <summary className="text-muted-foreground cursor-pointer">
              Advanced · Provider details
            </summary>
            {row.attempts === null ? (
              <p className="mt-2">Provider usage unavailable.</p>
            ) : !row.attempts.length ? (
              <p className="mt-2">No hosted model call · 0 tokens · $0 provider cost.</p>
            ) : (
              row.attempts.map((a, i) => (
                <p className="mt-2 leading-5" key={i}>
                  {a.provider} / {a.model} · {a.status} · {a.fallback ? 'Fallback' : 'Primary'}
                  <br />
                  Input {a.input ?? 'unavailable'} · Output {a.output ?? 'unavailable'} · Total{' '}
                  {a.total ?? 'unavailable'}
                  <br />
                  Estimated provider cost {a.usd === null ? 'unavailable' : '$' + a.usd.toFixed(6)}
                  {a.rateCard && ' · Rate card ' + a.rateCard}
                </p>
              ))
            )}
          </details>
        </article>
      ))}
    </div>
  )
}
