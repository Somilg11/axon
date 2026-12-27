import type { v1 } from '@axon/contracts'
import { BookOpenCheck, Headphones, MessagesSquare } from 'lucide-react'
import { Panel } from '@axon/ui'
import { AnswerCascade } from '@/components/kit/answer-cascade'
import { DailyActivity } from './daily-activity'

export function BotCharts({ data }: { data: v1.bots.Overview }) {
  const totals = data.usage.all
  const source = (key: 'integration' | 'playground' | 'legacy') =>
    data.daily.reduce((n, row) => n + row[key], 0)
  const sources = [
    { label: 'Your app', value: source('integration') },
    { label: 'Playground tests', value: source('playground') },
    { label: 'Unknown source', value: source('legacy') },
  ].filter((row, i) => i < 2 || row.value > 0)
  return (
    <>
      <section data-tour="cascade" className="surface p-4 sm:p-6">
        <h2 className="mb-5 text-lg font-medium tracking-tight">Where questions stop</h2>
        <AnswerCascade
          input={{
            title: 'Questions',
            subtitle: `${totals.messages.toLocaleString()} in this period`,
            icon: <MessagesSquare />,
            children: (
              <dl className="space-y-2">
                {sources.map((row) => (
                  <div key={row.label} className="flex justify-between gap-3">
                    <dt className="text-muted-foreground">{row.label}</dt>
                    <dd className="tabular-nums">{row.value.toLocaleString()}</dd>
                  </div>
                ))}
              </dl>
            ),
          }}
          tiers={[
            {
              name: 'Answered',
              detail: 'Quoted from your policy',
              count: totals.answered,
              tone: 'mint',
              icon: <BookOpenCheck />,
            },
            {
              name: 'Your team',
              detail: 'Handed off for review',
              count: totals.handoffs,
              tone: 'peach',
              icon: <Headphones />,
            },
          ]}
          footer="Includes Playground tests. Errors can overlap either outcome."
        />
      </section>
      <Panel title="Daily activity">
        <DailyActivity rows={data.daily} />
      </Panel>
    </>
  )
}
