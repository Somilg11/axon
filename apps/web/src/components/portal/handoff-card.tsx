import type { v1 } from '@axon/contracts'
import { Panel } from '@axon/ui'

import { handoff } from './handoff'
export function Handoff({ run }: { run: v1.runs.RunDetail }) {
  const { ready, policy, missing, facts } = handoff(run)
  return (
    <Panel title="Operator handoff">
      <div className="space-y-4 text-[13px] leading-5 [overflow-wrap:anywhere]">
        <p className="text-muted-foreground text-xs">
          Controlled fixture · Read only · No action taken
        </p>
        <h2 className="text-base font-semibold">
          {ready ? 'Capture confirmed · webhook failed' : 'Human review required'}
        </h2>
        <dl className="divide-border divide-y">
          {facts.map(([name, ref, status]) => (
            <div className="flex flex-wrap justify-between gap-2 py-2" key={name}>
              <dt className="text-muted-foreground">
                {name} · {ref}
              </dt>
              <dd className="font-medium">{status?.replaceAll('_', ' ')}</dd>
            </div>
          ))}
        </dl>
        {policy && (
          <blockquote className="border-primary bg-muted/40 rounded-r-lg border-l-2 p-3">
            <strong>{policy.title}</strong>
            {!ready && (
              <p className="text-muted-foreground text-xs">
                Reference only · applicability unverified
              </p>
            )}
            <p className="my-2 whitespace-pre-wrap">{policy.quote}</p>
            <footer className="text-muted-foreground text-xs">
              Version {policy.version}
              <br />
              Citation {policy.citation}
            </footer>
          </blockquote>
        )}
        <p>
          <strong>Missing evidence</strong>
          <br />
          {missing.join(' · ') || 'None for these checks'}
        </p>
        <div className="bg-primary/10 rounded-lg p-3">
          <strong>Next human check</strong>
          <p>
            {ready
              ? 'Confirm settlement with the provider and check for a later successful delivery before considering a replay.'
              : 'Reconcile all payment attempts with the provider and verify the current recovery policy. Keep the case open.'}
          </p>
        </div>
      </div>
    </Panel>
  )
}
