import { expect, it } from 'vitest'
import type { v1 } from '@axon/contracts'
import { handoff } from '../src/components/portal/handoff'

function replay(
  status = 'SUCCEEDED',
  text = 'Confirm capture.',
  hits: unknown[] = [{ id: 'chunk', documentId: 'version', content: 'Confirm capture.' }],
) {
  return {
    status: 'SHADOW_COMPLETE',
    rootCause: 'PAYMENT_WEBHOOK_FAILURE',
    steps: [
      {
        kind: 'KNOWLEDGE_RETRIEVAL',
        status,
        output: status === 'FAILED' ? { code: 'timeout' } : {},
      },
      {
        kind: 'KNOWLEDGE_SYNTHESIS',
        status: 'SUCCEEDED',
        output: { grounded: true, claims: [{ chunkId: 'chunk', text }] },
      },
    ],
    evidence: [
      { tool: 'get_order', result: { id: 'ord', status: 'PAYMENT_FAILED' } },
      {
        tool: 'get_payment',
        result: { id: 'pay', orderId: 'ord', status: 'CAPTURED', capturedMinor: 100 },
      },
      { tool: 'check_webhook_status', result: [{ paymentId: 'pay', status: 'FAILED' }] },
      { tool: 'search_knowledge', result: { hits } },
    ],
  } as unknown as v1.runs.RunDetail
}
it('requires linked stored evidence and a verbatim cited quote', () => {
  expect(handoff(replay())).toMatchObject({
    ready: true,
    policy: { quote: 'Confirm capture.', citation: 'chunk', version: 'version' },
  })
  expect(handoff(replay('SUCCEEDED', 'Invented.')).ready).toBe(false)
  const run = replay()
  run.evidence[2]!.result = [{ paymentId: 'other', status: 'FAILED' }]
  expect(handoff(run).ready).toBe(false)
})
it('distinguishes timeout from a completed empty search and missing delivery', () => {
  expect(handoff(replay('FAILED', '', [])).missing).toContain('Policy lookup unavailable')
  const empty = replay('SUCCEEDED', '', [])
  empty.evidence[2]!.result = []
  expect(handoff(empty).missing).toEqual([
    'No webhook delivery found for this attempt',
    'No matching published policy found',
  ])
  empty.evidence.splice(2, 1)
  expect(handoff(empty).missing).toContain('Webhook lookup unavailable')
})
