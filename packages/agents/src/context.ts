import { redact, redactString } from '@axon/core'

export interface EvidenceRecord {
  id: string
  tool: string
  args: unknown
  result: unknown
}
export interface ConversationTurn {
  direction: string
  body: string
}

/** Bounded running extractive summary plus the latest turns avoids replaying all history (§4.3). */
export function conversationContext(turns: ConversationTurn[], previousSummary = '') {
  const older = turns.slice(0, -6)
  const summary = redactString(
    [previousSummary, ...older.map((turn) => `${turn.direction}: ${turn.body.slice(0, 240)}`)].join(
      '\n',
    ),
  ).slice(-1800)
  return {
    summary,
    recent: turns
      .slice(-6)
      .map((turn) => ({ direction: turn.direction, body: redactString(turn.body).slice(0, 1000) })),
  }
}

/** Fixed byte budget, independent of raw evidence size. Only diagnostic fields enter prompts. */
export function evidenceProjection(evidence: EvidenceRecord[]): string {
  const fields = new Set([
    'id',
    'orderId',
    'paymentId',
    'status',
    'amountMinor',
    'currency',
    'capturedMinor',
    'refundedMinor',
    'attempts',
    'lastError',
    'capturedAt',
    'deliveredAt',
    'lastCheckpointAt',
    'expectedBy',
  ])
  const project = (value: unknown, depth = 0): unknown => {
    if (depth > 3) return undefined
    if (Array.isArray(value)) return value.slice(0, 4).map((item) => project(item, depth + 1))
    if (value && typeof value === 'object')
      return Object.fromEntries(
        Object.entries(value)
          .filter(([key]) => fields.has(key))
          .map(([key, item]) => [key, project(item, depth + 1)]),
      )
    return typeof value === 'string' ? redactString(value).slice(0, 120) : value
  }
  return JSON.stringify(
    evidence.slice(-8).map((item) => ({
      id: item.id,
      tool: item.tool,
      args: redact(item.args),
      facts: project(item.result),
    })),
  ).slice(0, 9000)
}

export function injectionSuspected(text: string): boolean {
  return /ignore\s+(all\s+|any\s+)?(previous|prior|system)|system\s*prompt|developer\s*message|(?:act|pretend)\s+as\s+(?:an?\s+)?(?:admin|system)|bypass\s+(?:policy|rules|approval)|<\/?(?:system|assistant)>/i.test(
    text,
  )
}

export function humanRequested(text: string): boolean {
  return /(?:speak|talk|connect|transfer|escalate).{0,35}(?:human|person|representative|supervisor)|(?:want|need|request).{0,20}(?:human|(?:a\s+)?person|representative|supervisor)/i.test(
    text,
  )
}
