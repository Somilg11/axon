import { z } from 'zod'
import { conversationId } from '../common/primitives.js'
import { searchKnowledge } from './knowledge.js'

export const category = z.enum([
  'PAYMENT',
  'REFUND',
  'SHIPPING',
  'ACCOUNT',
  'SUBSCRIPTION',
  'OTHER',
])
export const rootCause = z.enum([
  'PAYMENT_WEBHOOK_FAILURE',
  'PAYMENT_DECLINED',
  'REFUND_PENDING',
  'SHIPMENT_DELAY',
  'SUBSCRIPTION_ISSUE',
  'ACCOUNT_SECURITY',
  'UNKNOWN',
])
export const runStatus = z.enum(['RUNNING', 'SHADOW_COMPLETE', 'ESCALATED', 'FAILED'])
export const createRun = z
  .object({
    conversationId,
    mode: z.enum(['demo', 'triage', 'investigation', 'knowledge']),
    knowledge: searchKnowledge.optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if ((data.mode === 'knowledge') !== Boolean(data.knowledge))
      ctx.addIssue({
        code: 'custom',
        path: ['knowledge'],
        message:
          'Knowledge mode requires explicit query, policy date, jurisdiction, and product line. Other modes do not accept knowledge input.',
      })
  })
export const runFilters = z.object({
  conversationId: conversationId.optional(),
  status: runStatus.optional(),
  category: category.optional(),
  rootCause: rootCause.optional(),
  confidence: z.enum(['low', 'medium', 'high']).optional(),
  promptVersion: z.string().max(100).optional(),
})
export const unmaskMessage = z
  .object({
    messageId: z.string().min(1),
    reason: z.string().trim().min(10).max(500),
  })
  .strict()
export const ticketFilters = runFilters.omit({ status: true, conversationId: true }).extend({
  status: z.enum(['OPEN', 'PENDING', 'AWAITING_CUSTOMER', 'RESOLVED', 'CLOSED']).optional(),
  priority: z.enum(['LOW', 'NORMAL', 'HIGH', 'URGENT']).optional(),
  search: z.string().max(200).optional(),
  slaRisk: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
})
export const dashboard = z.object({
  conversations: z.array(z.object({ status: z.string(), count: z.number().int() })),
  slaRisk: z.number().int(),
  runs: z.array(
    z.object({
      status: runStatus,
      count: z.number().int(),
      tokens: z.number().int(),
      costCredits: z.number(),
    }),
  ),
})
export type Dashboard = z.infer<typeof dashboard>
export const ticket = z.object({
  id: z.string(),
  subject: z.string().nullable(),
  status: z.string(),
  priority: z.string(),
  channel: z.string(),
  queueId: z.string().nullable(),
  workspaceId: z.string(),
  customerId: z.string().nullable(),
  slaDueAt: z.string().nullable(),
  openedAt: z.string(),
  runs: z.array(
    z.object({
      id: z.string(),
      status: runStatus,
      category: category.nullable(),
      rootCause: rootCause.nullable(),
      confidence: z.number().nullable(),
      mode: z.string(),
    }),
  ),
})
export type Ticket = z.infer<typeof ticket>
export const triageOutput = z
  .object({
    category,
    subcategory: z.string().min(1).max(100),
    intent: z.string().min(1).max(100),
    priority: z.enum(['LOW', 'NORMAL', 'HIGH', 'URGENT']),
    sentiment: z.enum(['POSITIVE', 'NEUTRAL', 'NEGATIVE']),
    customer_effort: z.enum(['FIRST_CONTACT', 'REPEAT_CONTACT']),
    language: z.string().regex(/^[a-z]{2,3}(-[A-Za-z]{2,4})?$/),
    pii_detected: z.array(z.enum(['email', 'phone', 'address', 'order_id', 'payment_id'])).max(5),
    requires_investigation: z.boolean(),
    suggested_playbook: z.enum([
      'payment_webhook_recovery',
      'refund_review',
      'shipment_tracking',
      'human_review',
    ]),
    confidence: z.number().min(0).max(1),
    duplicate_of: z.string().nullable(),
    spam: z.boolean(),
    abuse: z.boolean(),
    human_requested: z.boolean(),
  })
  .strict()
export const investigationOutput = z
  .object({
    root_cause: rootCause,
    evidence_ids: z.array(z.string()).max(8),
    reasoning: z.string().min(1).max(2000),
    confidence: z.number().min(0).max(1),
    recommended_action: z.enum([
      'RETRY_WEBHOOK',
      'REVIEW_REFUND',
      'CONTACT_CARRIER',
      'HUMAN_REVIEW',
      'NONE',
    ]),
    alternatives_considered: z.array(z.string().max(200)).max(5),
    unknowns: z.array(z.string().max(300)).max(10),
  })
  .strict()
export const readTool = z.enum(['get_order', 'get_payment', 'check_webhook_status', 'get_refund'])
export const investigationDecision = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('read'), tool: readTool, id: z.string().min(1).max(100) }).strict(),
  z.object({ kind: z.literal('conclude'), output: investigationOutput }).strict(),
])

export type TriageOutput = z.infer<typeof triageOutput>
export type InvestigationOutput = z.infer<typeof investigationOutput>

/** Public replay format. Inputs, outputs, and evidence always contain redacted data (§9.3). */
export const runStep = z.object({
  id: z.string(),
  runId: z.string(),
  sequence: z.number().int(),
  kind: z.string(),
  status: z.enum(['STARTED', 'SUCCEEDED', 'FAILED']),
  inputHash: z.string(),
  input: z.unknown(),
  output: z.unknown(),
  promptVersion: z.string().nullable(),
  provider: z.string().nullable(),
  model: z.string().nullable(),
  modelVersion: z.string().nullable(),
  inputTokens: z.number().int(),
  outputTokens: z.number().int(),
  costCredits: z.number(),
  latencyMs: z.number().int(),
  startedAt: z.string(),
  completedAt: z.string().nullable(),
})
export const run = z.object({
  id: z.string(),
  conversationId: z.string(),
  workspaceId: z.string(),
  mode: z.enum(['demo', 'triage', 'investigation', 'knowledge']),
  status: runStatus,
  autonomyLevel: z.literal(0),
  category: category.nullable(),
  rootCause: rootCause.nullable(),
  confidence: z.number().nullable(),
  injectionSuspected: z.boolean(),
  promptVersion: z.string().nullable(),
  summary: z.string().nullable(),
  tokenCount: z.number().int(),
  costCredits: z.number(),
  createdAt: z.string(),
  completedAt: z.string().nullable(),
})
export const evidence = z.object({
  id: z.string(),
  runId: z.string(),
  stepId: z.string(),
  tool: z.string(),
  args: z.unknown(),
  result: z.unknown(),
  createdAt: z.string(),
})
export const runDetail = run.extend({ steps: z.array(runStep), evidence: z.array(evidence) })
export type Run = z.infer<typeof run>
export type RunStep = z.infer<typeof runStep>
export type RunDetail = z.infer<typeof runDetail>
export type RunFilters = z.infer<typeof runFilters>
