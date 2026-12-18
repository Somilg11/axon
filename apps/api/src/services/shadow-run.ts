import { demoAttempt, fixtureModel } from './demo.js'
import { runKnowledge } from './knowledge-run.js'
import { runShadow, type ModelPort } from '@axon/agents'
import { ConfigurationError, ForbiddenError, redact } from '@axon/core'
import { assertAuthorized, type Principal } from '@axon/auth'
import { currentClient, tenantWhere, withTenant, type TenantScope } from '@axon/db'
import { LlmClient, ProviderRegistry } from '@axon/llm'
import { rootLogger } from '@axon/telemetry'
import { RunService, conversationVisibility, createServiceContext } from '@axon/services'
import { ToolGateway, createStandardRegistry } from '@axon/tools'
import type { FastifyInstance } from 'fastify'

/** The transport owns scheduling; agents receive only a read gateway and a persistence port. */
export class ShadowRunCoordinator {
  readonly runs: RunService
  private readonly gateway: ToolGateway
  private readonly active = new Set<Promise<void>>()

  constructor(
    private readonly app: FastifyInstance,
    private readonly model?: ModelPort,
  ) {
    const context = createServiceContext(app.axon.prisma, app.axon.clock)
    this.runs = new RunService(context)
    this.gateway = new ToolGateway({
      registry: createStandardRegistry(),
      prisma: app.axon.prisma,
      services: { context, ...app.axon.services },
      logger: rootLogger,
      clock: app.axon.clock,
    })
  }

  configured() {
    return Boolean(this.model || new ProviderRegistry().configuredProviders().length)
  }

  launch(scope: TenantScope, id: string, principal: Principal) {
    const job = this.execute(scope, id, principal)
      .catch(async () => {
        this.app.log.error({ runId: id }, 'Shadow run failed; preserving trace for review')
        await withTenant(this.app.axon.prisma, scope, () =>
          this.runs.finish(scope, id, {
            status: 'FAILED',
            summary: 'Worker failed. Review the persisted trace before retrying.',
          }),
        ).catch(() => undefined)
      })
      .finally(() => {
        this.active.delete(job)
      })
    this.active.add(job)
  }

  async drain() {
    await Promise.allSettled([...this.active])
  }

  private async execute(scope: TenantScope, id: string, principal: Principal) {
    const tx = <T>(fn: () => Promise<T>) => withTenant(this.app.axon.prisma, scope, fn)
    const run = await tx(() => this.runs.get(scope, id))
    const conversation = await tx(() =>
      this.app.axon.services.conversations.detail(scope, run.conversationId),
    )
    const resource = {
      type: 'conversation' as const,
      id: conversation.id,
      organizationId: scope.organizationId,
      workspaceId: conversation.workspaceId,
      queueId: conversation.queueId,
      assigneeId: conversation.assigneeId,
    }
    assertAuthorized({ principal, action: 'read', resource })
    assertAuthorized({ principal, action: 'execute', resource: { ...resource, type: 'run' } })
    const boundScope = { ...scope, workspaceId: conversation.workspaceId }
    const fixture =
      run.mode === 'investigation' &&
      (await tx(() => this.runs.detail(boundScope, id))).steps.some(
        (step) => step.kind === 'KNOWLEDGE_REQUEST',
      )
        ? demoAttempt(boundScope, conversation.id)
        : undefined
    if (fixture || run.mode === 'knowledge') {
      assertAuthorized({
        principal,
        action: 'read',
        resource: {
          type: 'knowledge',
          id: conversation.workspaceId,
          organizationId: scope.organizationId,
          workspaceId: conversation.workspaceId,
        },
      })
      if (!fixture) {
        await runKnowledge(this.app, boundScope, id, this.runs, this.gateway)
        return
      }
    }
    if (run.mode === 'demo') {
      // Synthetic reference events are labelled at both run and row level. No business API is called.
      for (const [kind, output] of [
        [
          'TRIAGE',
          { fixture: true, category: 'PAYMENT', confidence: 0.93, promptVersion: 'demo/1' },
        ],
        [
          'INVESTIGATION',
          {
            fixture: true,
            root_cause: 'PAYMENT_WEBHOOK_FAILURE',
            evidence: ['Captured payment', 'Order PAYMENT_FAILED', 'Webhook failed with 504'],
          },
        ],
        ['POLICY', { fixture: true, rule: 'demo.shadow_only', decision: 'RECOMMEND_ONLY' }],
        [
          'RECOMMENDATION',
          {
            fixture: true,
            action: 'RETRY_WEBHOOK',
            expected_state_after: { 'order.status': 'CONFIRMED' },
            executed: false,
          },
        ],
      ] as const) {
        const step = await tx(() =>
          this.runs.startStep(boundScope, id, kind, { fixture: true }, 'demo/1'),
        )
        await tx(() => this.runs.finishStep(boundScope, step.id, output))
      }
      await tx(() =>
        this.runs.finish(boundScope, id, {
          status: 'SHADOW_COMPLETE',
          category: 'PAYMENT',
          rootCause: 'PAYMENT_WEBHOOK_FAILURE',
          confidence: 0.93,
          summary: 'Demo reference trace. Synthetic evidence; no action executed.',
          promptVersion: 'demo/1',
        }),
      )
      return
    }
    if (!fixture && !this.configured())
      throw new ConfigurationError('Configure an LLM provider before running agents.')
    const bootstrap = await tx(async () => {
      const db = currentClient(this.app.axon.prisma)
      const customerId = conversation.customerId
      const customer = customerId
        ? await this.app.axon.services.customers.detail(boundScope, customerId)
        : null
      const duplicates = customerId
        ? await db.conversation.findMany({
            where: {
              ...tenantWhere(boundScope),
              ...conversationVisibility(principal),
              customerId,
              id: { not: conversation.id },
              status: { in: ['OPEN', 'PENDING', 'AWAITING_CUSTOMER'] },
            },
            take: 20,
            orderBy: { openedAt: 'desc' },
            select: { id: true, subject: true, status: true },
          })
        : []
      const orders = customerId
        ? await db.order.findMany({
            where: {
              ...tenantWhere(boundScope),
              customerId,
              ...(fixture ? { externalRef: fixture.order } : {}),
            },
            take: 20,
            orderBy: { placedAt: 'desc' },
            select: {
              id: true,
              payments: {
                where: {
                  ...tenantWhere(boundScope),
                  ...(fixture ? { externalRef: fixture.payment } : {}),
                },
                select: { id: true },
              },
              refunds: { select: { id: true } },
            },
          })
        : []
      return {
        customer: redact(customer),
        eligibleDuplicates: duplicates.map((d) => ({
          ...d,
          subject: d.subject ? String(redact(d.subject)) : null,
        })),
        resources: {
          orderIds: orders.map((o) => o.id),
          paymentIds: orders.flatMap((o) => o.payments.map((p) => p.id)),
          refundIds: orders.flatMap((o) => o.refunds.map((r) => r.id)),
        },
      }
    })
    // Finish the investigation once, outside the model failure handler. A retrieval
    // error must never re-enter agent escalation and launch a second search.
    let investigation: Parameters<RunService['finish']>[2] | undefined
    await runShadow(
      { mode: run.mode as 'triage' | 'investigation', conversation, ...bootstrap },
      {
        model: fixture
          ? fixtureModel
          : (this.model ?? new LlmClient({ timeoutMs: 30_000, attemptsPerModel: 1 })),
        startStep: async (kind, input, version) =>
          (await tx(() => this.runs.startStep(boundScope, id, kind, input, version))).id,
        finishStep: async (stepId, output, metadata, failed) => {
          await tx(() => this.runs.finishStep(boundScope, stepId, output, metadata, failed))
        },
        storeEvidence: async (stepId, tool, args, result) =>
          (await tx(() => this.runs.evidence(boundScope, id, stepId, tool, args, result))).id,
        read: async (tool, args, stepId) => {
          // This second allowlist is independent of what the model schema claims.
          if (!['get_order', 'get_payment', 'check_webhook_status', 'get_refund'].includes(tool))
            throw new ForbiddenError('Shadow runs may only read.')
          const outcome = await this.gateway.call({
            tool,
            args,
            role: 'investigation_agent',
            scope: boundScope,
            runId: id,
            stepId,
            actor: { type: 'AGENT', id: 'investigation_agent' },
          })
          if (outcome.status !== 'ok')
            throw new ForbiddenError('Investigation read denied.', { rule: outcome.reason })
          return outcome.result
        },
        finish: async (data) => {
          if (fixture) investigation = data
          else await tx(() => this.runs.finish(boundScope, id, data))
        },
      },
    )
    if (investigation)
      await runKnowledge(this.app, boundScope, id, this.runs, this.gateway, investigation)
  }
}
