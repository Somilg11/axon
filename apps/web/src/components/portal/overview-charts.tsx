import type { v1 } from '@axon/contracts'
import { Panel } from '@axon/ui'
import { DailyActivity } from './daily-activity'
export function BotCharts({ data }: { data: v1.bots.Overview }) {
  const totals = data.usage.all
  const source = (key: 'integration' | 'playground' | 'legacy') =>
    data.daily.reduce((n, row) => n + row[key], 0)
  return (
    <div className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(260px,1fr)] [&>*]:min-w-0">
      <Panel title="Daily activity">
        <DailyActivity rows={data.daily} />
      </Panel>
      <Panel title="Outcomes and traffic">
        <dl className="divide-border divide-y text-sm">
          {[
            { label: 'Answered', value: totals.answered, color: 'text-emerald-300' },
            { label: 'Handed off', value: totals.handoffs, color: 'text-amber-300' },
            { label: 'Recorded errors', value: totals.failures, color: 'text-red-300' },
            { label: 'Integration', value: source('integration'), color: '' },
            { label: 'Playground · test', value: source('playground'), color: '' },
            { label: 'Legacy · unknown source', value: source('legacy'), color: '' },
          ].map((row) => (
            <div key={row.label} className="flex items-center justify-between gap-2 py-2">
              <dt className="text-muted-foreground text-xs">{row.label}</dt>
              <dd className={'tabular-nums ' + row.color}>{row.value.toLocaleString()}</dd>
            </div>
          ))}
        </dl>
        <p className="text-muted-foreground mt-3 text-xs leading-5">
          Answered and handed off partition {totals.messages} accepted messages. Errors may overlap
          either outcome. Traffic counts include test messages.
        </p>
      </Panel>
    </div>
  )
}
