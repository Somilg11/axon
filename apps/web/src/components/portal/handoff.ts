import type { v1 } from '@axon/contracts'
function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}
function label(value: unknown) {
  return typeof value === 'string' ? value : ''
}

/** Only completed, stored reads supply facts. A missing result never means an empty list. */
export function handoff(run: v1.runs.RunDetail) {
  const read = (tool: string) => run.evidence.find((row) => row.tool === tool)?.result
  const order = record(read('get_order'))
  const payment = record(read('get_payment'))
  const hooks = read('check_webhook_status')
  const hook = record(Array.isArray(hooks) ? hooks[0] : undefined)
  const linked = Boolean(order.id && payment.orderId === order.id)
  const delivery = Boolean(linked && payment.id && hook.paymentId === payment.id)
  const captured = linked && payment.status === 'CAPTURED' && Number(payment.capturedMinor) > 0
  const verified =
    captured &&
    order.status === 'PAYMENT_FAILED' &&
    delivery &&
    hook.status === 'FAILED' &&
    Array.isArray(hooks) &&
    hooks.length === 1
  const retrieval = run.steps.find((step) => step.kind === 'KNOWLEDGE_RETRIEVAL')
  const draft = record(
    run.steps.find((step) => step.kind === 'KNOWLEDGE_SYNTHESIS' && step.status === 'SUCCEEDED')
      ?.output,
  )
  const claim = record(Array.isArray(draft.claims) ? draft.claims[0] : null)
  const hits = record(read('search_knowledge')).hits
  const hit = record(
    Array.isArray(hits) ? hits.find((item) => record(item).id === claim.chunkId) : null,
  )
  const quote = label(claim.text)
  const cited =
    retrieval?.status === 'SUCCEEDED' &&
    draft.grounded === true &&
    quote &&
    hit.documentId &&
    hit.id &&
    label(hit.content).includes(quote)
  const policy = cited
    ? { quote, title: label(hit.title), version: label(hit.documentId), citation: label(hit.id) }
    : null
  const unavailable = retrieval?.status !== 'SUCCEEDED' || !Array.isArray(hits)
  const missing = [
    !order.status && 'Order lookup unavailable',
    !payment.status
      ? 'Payment lookup unavailable'
      : !linked
        ? 'Order and payment link unverified'
        : !captured
          ? 'Capture unverified for this attempt'
          : '',
    !Array.isArray(hooks)
      ? 'Webhook lookup unavailable'
      : !hooks.length
        ? 'No webhook delivery found for this attempt'
        : !delivery
          ? 'Delivery link unverified'
          : '',
    !policy &&
      (unavailable
        ? 'Policy lookup unavailable'
        : !hits.length
          ? 'No matching published policy found'
          : 'No verified recovery excerpt'),
  ].filter(Boolean)
  return {
    policy,
    missing,
    ready:
      verified &&
      !!policy &&
      run.status === 'SHADOW_COMPLETE' &&
      run.rootCause === 'PAYMENT_WEBHOOK_FAILURE',
    facts: [
      ['Order', label(order.externalRef), label(order.status)],
      ['Payment', label(payment.externalRef), label(payment.status)],
      [
        'Webhook',
        delivery ? label(hook.event) : '',
        delivery
          ? [
              label(hook.status),
              typeof hook.attempts === 'number' ? hook.attempts + ' attempts' : '',
              label(hook.lastError),
            ]
              .filter(Boolean)
              .join(' · ')
          : '',
      ],
    ].filter((row) => row[2]),
  }
}
