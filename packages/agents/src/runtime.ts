import { v1 } from '@axon/contracts'
import { redact, toAppError } from '@axon/core'
import type { LlmCallMetadata, StructuredOptions } from '@axon/llm'
import { LlmError } from '@axon/llm'
import type { z } from 'zod'
import {
  conversationContext,
  evidenceProjection,
  humanRequested,
  injectionSuspected,
  type ConversationTurn,
  type EvidenceRecord,
} from './context.js'
import { TRIAGE_SYSTEM, TRIAGE_VERSION } from './prompts/triage.v1.js'
import { INVESTIGATION_SYSTEM, INVESTIGATION_VERSION } from './prompts/investigation.v1.js'

type ShadowMetadata = Omit<LlmCallMetadata, 'provider'> & {
  provider: LlmCallMetadata['provider'] | 'fixture'
}
export interface ModelPort {
  generateStructured<S extends z.ZodTypeAny>(
    options: StructuredOptions<S>,
  ): Promise<{ value: z.infer<S>; metadata: ShadowMetadata }>
}
export interface RunPorts {
  model: ModelPort
  startStep(kind: string, input: unknown, version?: string): Promise<string>
  finishStep(
    id: string,
    output: unknown,
    metadata?: ShadowMetadata,
    failed?: boolean,
  ): Promise<void>
  read(tool: string, args: Record<string, string>, stepId: string): Promise<unknown>
  storeEvidence(stepId: string, tool: string, args: unknown, result: unknown): Promise<string>
  finish(data: {
    status: 'SHADOW_COMPLETE' | 'ESCALATED'
    summary: string
    category?: string
    rootCause?: string
    confidence?: number
    injectionSuspected?: boolean
    promptVersion?: string
  }): Promise<void>
}
export interface RunInput {
  mode: 'triage' | 'investigation'
  conversation: {
    id: string
    subject: string | null
    channel: string
    messages: ConversationTurn[]
  }
  customer: unknown
  eligibleDuplicates: Array<{ id: string; subject: string | null; status: string }>
  resources: { orderIds: string[]; paymentIds: string[]; refundIds: string[] }
}
export const DEFAULT_BUDGET = {
  maxToolCalls: 8,
  maxSteps: 20,
  maxInputTokens: 6000,
  maxOutputTokens: 1200,
  maxTotalTokens: 24_000,
  maxCostCredits: 10,
}
export type RunBudget = typeof DEFAULT_BUDGET

/** Bounded, read-only shadow workflow. All I/O goes through ports, never a database or provider SDK. */
export async function runShadow(
  input: RunInput,
  ports: RunPorts,
  budget: RunBudget = DEFAULT_BUDGET,
) {
  const evidence: EvidenceRecord[] = []
  let totalTokens = 0
  let cost = 0
  let steps = 0
  let toolCalls = 0
  let category: string | undefined
  const fullText = [
    input.conversation.subject,
    ...input.conversation.messages.map((m) => m.body),
  ].join('\n')
  const injection = injectionSuspected(fullText)
  const context = conversationContext(input.conversation.messages)
  const escalate = async (reason: string) => {
    const id = await ports.startStep('ESCALATION', {
      reason,
      evidenceIds: evidence.map((e) => e.id),
    })
    await ports.finishStep(id, {
      reason,
      evidenceIds: evidence.map((e) => e.id),
      partialEvidence: true,
    })
    await ports.finish({
      status: 'ESCALATED',
      summary: reason,
      category,
      rootCause: 'UNKNOWN',
      injectionSuspected: injection,
    })
  }
  async function generate<S extends z.ZodTypeAny>(
    schema: S,
    step: 'triage' | 'investigation',
    system: string,
    version: string,
    data: unknown,
  ): Promise<z.infer<S>> {
    const prompt = JSON.stringify({ untrusted_data: redact(data) })
    // UTF-8 bytes is a conservative upper bound for token count, unlike chars / 4.
    if (
      ++steps > budget.maxSteps ||
      Buffer.byteLength(prompt) + Buffer.byteLength(system) > budget.maxInputTokens ||
      totalTokens >= budget.maxTotalTokens ||
      cost >= budget.maxCostCredits
    )
      throw new BudgetExceeded()
    const id = await ports.startStep(step.toUpperCase(), { prompt }, version)
    try {
      const result = await ports.model.generateStructured({
        schema,
        schemaName: step === 'triage' ? 'Triage' : 'InvestigationDecision',
        step,
        system,
        prompt,
        promptVersion: version,
        maxTokens: Math.min(budget.maxOutputTokens, budget.maxTotalTokens - totalTokens),
        maxCostCredits: budget.maxCostCredits - cost,
      })
      totalTokens += result.metadata.usage.totalTokens
      cost += result.metadata.costCredits
      const parsed = schema.parse(result.value)
      await ports.finishStep(id, parsed, result.metadata)
      if (
        totalTokens > budget.maxTotalTokens ||
        cost > budget.maxCostCredits ||
        result.metadata.usage.inputTokens > budget.maxInputTokens ||
        result.metadata.usage.outputTokens > budget.maxOutputTokens
      )
        throw new BudgetExceeded()
      return parsed
    } catch (error) {
      if (!(error instanceof BudgetExceeded))
        await ports.finishStep(
          id,
          { code: toAppError(error).code },
          error instanceof LlmError ? error.metadata : undefined,
          true,
        )
      throw error
    }
  }

  try {
    const triage = await generate(v1.runs.triageOutput, 'triage', TRIAGE_SYSTEM, TRIAGE_VERSION, {
      conversation: {
        id: input.conversation.id,
        subject: input.conversation.subject,
        channel: input.conversation.channel,
        ...context,
      },
      customer: input.customer,
      eligible_duplicates: input.eligibleDuplicates,
    })
    category = triage.category
    if (
      triage.duplicate_of &&
      !input.eligibleDuplicates.some(
        (ticket) =>
          ticket.id === triage.duplicate_of &&
          ['OPEN', 'PENDING', 'AWAITING_CUSTOMER'].includes(ticket.status),
      )
    ) {
      await escalate('Invalid duplicate recommendation. Human review required.')
      return
    }
    if (
      triage.human_requested ||
      humanRequested(fullText) ||
      triage.category === 'ACCOUNT' ||
      triage.confidence < 0.6 ||
      triage.spam ||
      triage.abuse
    ) {
      await escalate('Triage requires human review. No action executed.')
      return
    }
    if (input.mode === 'triage' || !triage.requires_investigation) {
      await ports.finish({
        status: 'SHADOW_COMPLETE',
        summary: `Shadow triage: ${triage.category}. ${triage.intent}. No action executed.`,
        category,
        confidence: triage.confidence,
        injectionSuspected: injection,
        promptVersion: TRIAGE_VERSION,
      })
      return
    }
    const seen = new Set<string>()
    while (true) {
      const decision = await generate(
        v1.runs.investigationDecision,
        'investigation',
        INVESTIGATION_SYSTEM,
        INVESTIGATION_VERSION,
        {
          conversation: context,
          triage,
          resources: input.resources,
          evidence: evidenceProjection(evidence),
          remaining_reads: budget.maxToolCalls - toolCalls,
        },
      )
      if (decision.kind === 'conclude') {
        const output = decision.output
        const validCitations =
          output.evidence_ids.length > 0 &&
          output.evidence_ids.every((id) => evidence.some((e) => e.id === id))
        if (
          !validCitations ||
          output.root_cause === 'UNKNOWN' ||
          output.confidence < 0.6 ||
          output.unknowns.length > 0
        ) {
          await escalate('Investigation lacks sufficient cited evidence. Human review required.')
          return
        }
        await ports.finish({
          status: 'SHADOW_COMPLETE',
          summary: output.reasoning,
          category,
          rootCause: output.root_cause,
          confidence: output.confidence,
          injectionSuspected: injection,
          promptVersion: INVESTIGATION_VERSION,
        })
        return
      }
      if (toolCalls >= budget.maxToolCalls || ++steps > budget.maxSteps) throw new BudgetExceeded()
      const { tool, id } = decision
      const allowed =
        tool === 'get_order'
          ? input.resources.orderIds
          : tool === 'get_refund'
            ? input.resources.refundIds
            : input.resources.paymentIds
      const key = `${tool}:${id}`
      if (!allowed.includes(id) || seen.has(key)) {
        await escalate(
          'Investigation requested an unavailable or duplicate read. Human review required.',
        )
        return
      }
      seen.add(key)
      const field =
        tool === 'get_order' ? 'order_id' : tool === 'get_refund' ? 'refund_id' : 'payment_id'
      const args = { [field]: id }
      toolCalls++
      const stepId = await ports.startStep('TOOL_READ', { tool, args })
      try {
        const result = await ports.read(tool, args, stepId)
        const evidenceId = await ports.storeEvidence(stepId, tool, args, result)
        evidence.push({ id: evidenceId, tool, args, result })
        await ports.finishStep(stepId, { evidenceId, result })
      } catch (error) {
        await ports.finishStep(stepId, { code: toAppError(error).code }, undefined, true)
        throw error
      }
    }
  } catch (error) {
    await escalate(
      error instanceof BudgetExceeded
        ? 'Run budget exceeded. Partial evidence preserved for human review.'
        : 'Agent dependency or schema failed. Partial evidence preserved for human review.',
    )
  }
}

class BudgetExceeded extends Error {}
