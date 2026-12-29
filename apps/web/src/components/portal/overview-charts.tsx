import type { v1 } from '@axon/contracts'
import Link from 'next/link'
import { Panel } from '@axon/ui'
import { Button } from '@/components/ui/button'
import { OutcomeSplit } from '@/components/kit/outcome-split'
import { Astronaut } from '@/components/ui/astronaut'
import { DailyActivity } from './daily-activity'

/** Charts appear once there is something to chart. `widen` offers a longer period when one exists. */
export function BotCharts({ data, widen }: { data: v1.bots.Overview; widen?: () => void }) {
  const totals = data.usage.all
  if (!totals.messages)
    return (
      <section
        data-tour="cascade"
        className="bg-card flex items-center justify-between gap-6 rounded-lg border px-6 py-8"
      >
        <div>
          <h2 className="text-lg font-medium tracking-[-0.03em]">No questions in this period</h2>
          <p className="text-muted-foreground mt-1 max-w-md">
            Once customers ask something, this shows how much your policy answered and how much went
            to your team.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            {widen && (
              <Button variant="outline" onClick={widen}>
                Show last 30 days
              </Button>
            )}
            <Button asChild variant="outline">
              <Link href="/bots">Ask a test question</Link>
            </Button>
          </div>
        </div>
        <Astronaut asleep className="mr-6 max-sm:hidden" />
      </section>
    )
  return (
    <div className="grid gap-x-12 gap-y-8 lg:grid-cols-2">
      <div data-tour="cascade">
        <Panel title="Where questions stop">
          <OutcomeSplit answered={totals.answered} handoffs={totals.handoffs} />
        </Panel>
      </div>
      <Panel title="Daily activity">
        <DailyActivity rows={data.daily} />
      </Panel>
    </div>
  )
}
