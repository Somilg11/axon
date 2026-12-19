/**
 * CONTROL tools (§5.4).
 *
 * These do not change the customer's world; they change the RUN's. An agent
 * uses them to stop, to ask for a human, or to say it cannot proceed — which is
 * why they are available to every role, including the ones that hold no write
 * tools at all.
 *
 * §23.3 turns on this: the most important capability the system has is knowing
 * when not to act, and an agent that cannot escalate will act instead.
 */
import { z } from 'zod'
import { defineTool, type ToolDefinition } from '../types.js'

const EVERY_ROLE = [
  'triage_agent',
  'investigation_agent',
  'knowledge_agent',
  'resolution_agent',
  'escalation_agent',
  'verification_agent',
  'human_operator',
] as const

/**
 * Reason taxonomy, not free text (§11.1).
 *
 * Escalation reasons are a headline metric and drive the improvement loop, so
 * they have to be aggregatable. A free-text reason cannot be counted, cannot
 * be charted, and cannot gate an autonomy promotion.
 */
export const ESCALATION_REASONS = [
  'LOW_CONFIDENCE',
  'POLICY_BLOCKED',
  'MISSING_KNOWLEDGE',
  'TOOL_FAILURE',
  'CUSTOMER_ASKED_FOR_HUMAN',
  'HARD_STOP',
  'BUDGET_EXCEEDED',
  'VERIFICATION_FAILED',
  'NOVEL_ISSUE',
] as const

export const createEscalation = defineTool({
  name: 'create_escalation',
  version: 1,
  kind: 'control',
  riskClass: 'LOW_REVERSIBLE',
  description:
    'Hand the conversation to a human with the investigation attached. Not a failure — the product value in the cases the system cannot close.',
  inputSchema: z
    .object({
      conversation_id: z.string(),
      reason_code: z.enum(ESCALATION_REASONS),
      summary: z.string().min(1).max(5_000),
    })
    .strict(),
  outputSchema: z.unknown(),
  authorization: { roles: EVERY_ROLE },
  rateLimit: { perRun: 2, perTenantHour: 2000 },
  idempotency: { keyFrom: ['conversation_id', 'reason_code'] },
  // Escalating is always safe to undo by taking the ticket back, and always
  // safe to repeat. The inverse exists so the registry stays uniform.
  compensation: 'update_ticket',
  verification: {
    tool: 'get_ticket',
    argsFrom: (result) => ({
      conversation_id: (result as { conversationId: string }).conversationId,
    }),
    expect: () => ({ status: 'PENDING' }),
  },
  timeoutMs: 4_000,
  audit: 'always',
  execute: async (context, args) => {
    const note = await context.services.conversations.addMessage(
      context.scope,
      args.conversation_id,
      {
        direction: 'INTERNAL',
        authorType: 'AGENT',
        authorId: context.actor.id,
        body: `[ESCALATED: ${args.reason_code}]\n\n${args.summary}`,
      },
    )

    const conversation = await context.services.conversations.detail(
      context.scope,
      args.conversation_id,
    )

    // Only move the ticket if the transition is legal; an already-resolved
    // conversation being escalated is a state question, not an error.
    if (conversation.allowedTransitions.includes('PENDING')) {
      await context.services.conversations.updateStatus(
        context.scope,
        args.conversation_id,
        'PENDING',
        { actor: context.actor, ...(context.requestId ? { requestId: context.requestId } : {}) },
      )
    }

    return {
      conversationId: args.conversation_id,
      reasonCode: args.reason_code,
      noteId: note.id,
    }
  },
})

export const controlTools: ReadonlyArray<ToolDefinition<never, never>> = [
  createEscalation,
] as unknown as ReadonlyArray<ToolDefinition<never, never>>
