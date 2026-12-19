import { DependencyTimeoutError } from '@axon/core'
import { policyId } from './demo.js'
import { v1 } from '@axon/contracts'
import { extractiveDraft } from '@axon/knowledge'
import { groundingFailuresTotal, rootLogger } from '@axon/telemetry'
import { withTenant, type TenantScope } from '@axon/db'
import type { RunService } from '@axon/services'
import type { ToolGateway } from '@axon/tools'
import type { FastifyInstance } from 'fastify'

/** L0 extractive knowledge workflow. Search metadata is operator supplied and never grants policy authority. */
export async function runKnowledge(
  app: FastifyInstance,
  scope: TenantScope,
  runId: string,
  runs: RunService,
  gateway: ToolGateway,
  investigation?: Parameters<RunService['finish']>[2],
) {
  const tx = <T>(fn: () => Promise<T>) => withTenant(app.axon.prisma, scope, fn)
  const detail = await tx(() => runs.detail(scope, runId))
  const request = detail.steps.find((step) => step.kind === 'KNOWLEDGE_REQUEST')
  const input = v1.knowledge.searchKnowledge.parse(request?.input)
  const step = await tx(() => runs.startStep(scope, runId, 'KNOWLEDGE_RETRIEVAL', input))
  const outcome = await gateway
    .call({
      tool: 'search_knowledge',
      args: input,
      role: 'knowledge_agent',
      scope,
      runId,
      stepId: step.id,
      actor: { type: 'AGENT', id: 'knowledge_agent' },
    })
    .catch((error: unknown) => ({
      status: 'unavailable' as const,
      reason: error instanceof DependencyTimeoutError ? 'lookup_timeout' : 'lookup_unavailable',
    }))
  if (outcome.status !== 'ok') {
    await tx(() => runs.finishStep(scope, step.id, { reason: outcome.reason }, undefined, true))
    await tx(() =>
      runs.finish(scope, runId, {
        ...investigation,
        status: 'ESCALATED',
        summary: 'Knowledge retrieval unavailable. Human review required.',
      }),
    )
    return
  }
  const retrieved = v1.knowledge.knowledgeSearchResult.parse(outcome.result)
  const evidence = await tx(() =>
    runs.evidence(scope, runId, step.id, 'search_knowledge', input, retrieved),
  )
  await tx(() => runs.finishStep(scope, step.id, retrieved))
  const synthesis = await tx(() =>
    runs.startStep(scope, runId, 'KNOWLEDGE_SYNTHESIS', {
      citationIds: retrieved.hits.map((hit) => hit.id),
      kind: 'extractive',
    }),
  )
  // Publication can change after retrieval. Recheck before exposing a draft, even without a model call.
  const current = await tx(() => app.axon.services.knowledge.result(scope, input, retrieved.hits))
  const sources = investigation
    ? current.hits.filter((hit) => hit.documentId === policyId)
    : current.hits
  const draft = extractiveDraft(sources)
  await tx(() => runs.finishStep(scope, synthesis.id, draft, undefined, !draft.grounded))
  if (!draft.grounded) {
    groundingFailuresTotal.inc()
    rootLogger.warn(
      { runId, event: 'grounding_failure' },
      'Knowledge draft withheld for human review',
    )
    const escalation = await tx(() =>
      runs.startStep(scope, runId, 'ESCALATION', { reason: 'grounding_failure' }),
    )
    await tx(() =>
      runs.finishStep(scope, escalation.id, {
        reason: 'grounding_failure',
        evidenceIds: [evidence.id],
      }),
    )
  }
  await tx(() =>
    runs.finish(scope, runId, {
      ...investigation,
      status:
        draft.grounded && investigation?.status !== 'ESCALATED' ? 'SHADOW_COMPLETE' : 'ESCALATED',
      summary:
        investigation?.status === 'ESCALATED'
          ? investigation.summary
          : draft.grounded
            ? 'Cited source excerpts prepared for human review. No customer message sent or action executed.'
            : 'grounding_failure: insufficient current evidence. Human review required.',
    }),
  )
}
