import type { ModelPort } from '@axon/agents'
import type { TenantScope } from '@axon/db'
export const demoScope = {
  organizationId: 'org_JCATK7CMF2M9Z3C3FXRGWP7XKT',
  workspaceId: 'ws_0Y3K7D7K3DM15MW8TFBJRP4F08',
}
export const policyId = 'msg_DYYQBJ4V9527491F13GFSNBBBB'
export const attempts = new Map([
  ['cnv_RMXTVCD5T23YN2HTCTX3BG6S2D', { order: 'ORD-2005', payment: 'PAY-5005' }],
  ['cnv_ARGRPBD8YSDFZ4M7DJA6J55GBJ', { order: 'ORD-2004', payment: 'PAY-7004' }],
])
/** Explicit opt-in only on the local seeded database. */
export function localDemo() {
  if (
    process.env.AXON_LOCAL_DEMO !== '1' ||
    process.env.NODE_ENV === 'production' ||
    !process.env.DATABASE_URL
  )
    return false
  const db = new URL(process.env.DATABASE_URL)
  return ['localhost', '127.0.0.1'].includes(db.hostname) && db.pathname.startsWith('/axon')
}

export function demoAttempt(scope: TenantScope, id: string) {
  return localDemo() &&
    scope.organizationId === demoScope.organizationId &&
    scope.workspaceId === demoScope.workspaceId
    ? attempts.get(id)
    : undefined
}

/** Script the read sequence only. Require matching returned records before diagnosis. */
export const fixtureModel: ModelPort = {
  generateStructured: async (options) => {
    const data = JSON.parse(options.prompt).untrusted_data as {
      resources?: { orderIds: string[]; paymentIds: string[] }
      evidence?: string
    }
    let value: unknown
    if (options.step === 'triage')
      value = {
        category: 'PAYMENT',
        subcategory: 'PAYMENT_DEDUCTED_ORDER_FAILED',
        intent: 'RESOLVE_FAILED_ORDER',
        priority: 'HIGH',
        sentiment: 'NEGATIVE',
        customer_effort: 'FIRST_CONTACT',
        language: 'en',
        pii_detected: [],
        requires_investigation: true,
        suggested_playbook: 'payment_webhook_recovery',
        confidence: 0.93,
        duplicate_of: null,
        spam: false,
        abuse: false,
        human_requested: false,
      }
    else {
      const rows = JSON.parse(data.evidence ?? '[]') as {
        id: string
        facts: { id: string; orderId: string; status: string; capturedMinor: number }
      }[]
      const order = rows[0]?.facts
      const payment = rows[1]?.facts
      const hooks = rows[2]?.facts
      const verified =
        order?.status === 'PAYMENT_FAILED' &&
        payment?.status === 'CAPTURED' &&
        payment.orderId === order.id &&
        payment.capturedMinor > 0 &&
        Array.isArray(hooks) &&
        hooks.length === 1 &&
        hooks[0].paymentId === payment.id &&
        hooks[0].status === 'FAILED'
      const next = [
        ['get_order', data.resources?.orderIds[0]],
        ['get_payment', data.resources?.paymentIds[0]],
        ['check_webhook_status', data.resources?.paymentIds[0]],
      ][rows.length]
      value = next?.[1]
        ? { kind: 'read', tool: next[0], id: next[1] }
        : {
            kind: 'conclude',
            output: {
              root_cause: verified ? 'PAYMENT_WEBHOOK_FAILURE' : 'UNKNOWN',
              evidence_ids: rows.map((r) => r.id),
              reasoning: verified
                ? 'Captured payment with a failed order and failed delivery.'
                : 'Insufficient evidence for this attempt.',
              confidence: verified ? 0.93 : 0,
              recommended_action: 'HUMAN_REVIEW',
              alternatives_considered: [],
              unknowns: verified ? [] : ['Capture or delivery unverified'],
            },
          }
    }
    return {
      value: options.schema.parse(value),
      metadata: {
        provider: 'fixture',
        model: 'controlled-payment',
        label: 'fixture/1',
        step: options.step,
        usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
        costCredits: 0,
        latencyMs: 0,
        attempt: 0,
        failedOver: [],
      },
    }
  },
}
