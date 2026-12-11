import { createHash } from 'node:crypto'
import { NotFoundError, newId, redact, redactString } from '@axon/core'
import { appendAudit, tenantWhere, type TenantScope } from '@axon/db'
import { v1 } from '@axon/contracts'
import type { Principal } from '@axon/auth'
import type { Prisma } from '@axon/db'
import type { ServiceContext, WriteOptions } from './context.js'
import { conversationVisibility } from './visibility.js'
import { toPage, toPrismaArgs, type PaginationParams } from './pagination.js'

type Filters = v1.runs.RunFilters
const safeJson = (value: unknown): Prisma.InputJsonValue =>
  JSON.parse(JSON.stringify(redact(value ?? {}))) as Prisma.InputJsonValue

/** Durable shadow-run replay. Each method runs inside a short tenant transaction (§4.1). */
export class RunService {
  constructor(private readonly context: ServiceContext) {}

  private get db() {
    return this.context.prisma
  }

  async create(scope: TenantScope, conversationId: string, mode: string, options: WriteOptions) {
    const conversation = await this.db.conversation.findFirst({
      where: { ...tenantWhere(scope), id: conversationId },
    })
    if (!conversation) throw new NotFoundError('Conversation', conversationId)
    return this.context.atomic(async (db) => {
      const run = await db.run.create({
        data: {
          id: newId('run'),
          organizationId: scope.organizationId,
          workspaceId: conversation.workspaceId,
          conversationId,
          mode,
          autonomyLevel: 0,
        },
      })
      await appendAudit(db, {
        ...scope,
        actorType: options.actor?.type ?? 'SYSTEM',
        actorId: options.actor?.id,
        action: 'run.created',
        targetType: 'run',
        targetId: run.id,
        after: { mode, autonomyLevel: 0 },
        requestId: options.requestId,
      })
      return v1.runs.run.parse(JSON.parse(JSON.stringify(run)))
    })
  }

  async get(scope: TenantScope, id: string) {
    const run = await this.db.run.findFirst({ where: { ...tenantWhere(scope), id } })
    if (!run) throw new NotFoundError('Run', id)
    return run
  }

  async detail(scope: TenantScope, id: string) {
    const run = await this.get(scope, id)
    const steps = await this.db.runStep.findMany({
      where: { ...tenantWhere(scope), runId: id },
      orderBy: { sequence: 'asc' },
    })
    const evidence = await this.db.evidence.findMany({
      where: { ...tenantWhere(scope), runId: id },
      orderBy: { createdAt: 'asc' },
    })
    return v1.runs.runDetail.parse(JSON.parse(JSON.stringify({ ...run, steps, evidence })))
  }

  async list(scope: TenantScope, principal: Principal, filters: Filters, page: PaginationParams) {
    const { confidence, ...rest } = filters
    const rows = await this.db.run.findMany({
      where: {
        ...tenantWhere(scope),
        ...rest,
        conversation: {
          AND: [conversationVisibility(principal), conversationVisibility(principal, 'run:read')],
        },
        ...(confidence
          ? {
              confidence:
                confidence === 'low'
                  ? { lt: 0.6 }
                  : confidence === 'medium'
                    ? { gte: 0.6, lt: 0.85 }
                    : { gte: 0.85 },
            }
          : {}),
      },
      ...toPrismaArgs(page),
    })
    const result = toPage(rows, page.limit)
    return {
      ...result,
      data: result.data.map((row) => v1.runs.run.parse(JSON.parse(JSON.stringify(row)))),
    }
  }

  async startStep(
    scope: TenantScope,
    runId: string,
    kind: string,
    input: unknown,
    promptVersion?: string,
  ) {
    return this.context.atomic(async (db) => {
      // Lock the parent before allocating a sequence. Concurrent writes cannot fork the replay order.
      await db.$queryRaw`SELECT id FROM runs WHERE id = ${runId} AND "organizationId" = ${scope.organizationId} FOR UPDATE`
      const run = await this.get(scope, runId)
      const last = await db.runStep.findFirst({
        where: { ...tenantWhere(scope), runId },
        orderBy: { sequence: 'desc' },
      })
      const safe = safeJson(input)
      return db.runStep.create({
        data: {
          id: newId('stp'),
          organizationId: scope.organizationId,
          workspaceId: run.workspaceId,
          runId,
          sequence: (last?.sequence ?? 0) + 1,
          kind,
          input: safe,
          inputHash: createHash('sha256').update(JSON.stringify(safe)).digest('hex'),
          promptVersion,
        },
      })
    })
  }

  async finishStep(
    scope: TenantScope,
    id: string,
    output: unknown,
    usage?: {
      provider: string
      model: string
      label: string
      usage: { inputTokens: number; outputTokens: number }
      costCredits: number
      latencyMs: number
    },
    failed = false,
  ) {
    const step = await this.db.runStep.findFirst({ where: { ...tenantWhere(scope), id } })
    if (!step) throw new NotFoundError('Run step', id)
    return this.context.atomic(async (db) => {
      const updated = await db.runStep.update({
        where: { id },
        data: {
          output: safeJson(output),
          status: failed ? 'FAILED' : 'SUCCEEDED',
          completedAt: this.context.clock.now(),
          latencyMs:
            usage?.latencyMs ??
            Math.max(0, this.context.clock.epochMs() - step.startedAt.getTime()),
          ...(usage
            ? {
                provider: usage.provider,
                model: usage.model,
                modelVersion: usage.label,
                inputTokens: usage.usage.inputTokens,
                outputTokens: usage.usage.outputTokens,
                costCredits: usage.costCredits,
              }
            : {}),
        },
      })
      if (usage)
        await db.run.update({
          where: { id: step.runId },
          data: {
            tokenCount: { increment: usage.usage.inputTokens + usage.usage.outputTokens },
            costCredits: { increment: usage.costCredits },
          },
        })
      return updated
    })
  }

  async evidence(
    scope: TenantScope,
    runId: string,
    stepId: string,
    tool: string,
    args: unknown,
    result: unknown,
  ) {
    const run = await this.get(scope, runId)
    const step = await this.db.runStep.findFirst({
      where: { ...tenantWhere(scope), id: stepId, runId },
    })
    if (!step) throw new NotFoundError('Run step', stepId)
    return this.db.evidence.create({
      data: {
        id: newId('stp'),
        organizationId: scope.organizationId,
        workspaceId: run.workspaceId,
        runId,
        stepId,
        tool,
        args: safeJson(args),
        result: safeJson(result),
      },
    })
  }

  async finish(
    scope: TenantScope,
    id: string,
    data: {
      status: 'SHADOW_COMPLETE' | 'ESCALATED' | 'FAILED'
      summary: string
      category?: string
      rootCause?: string
      confidence?: number
      injectionSuspected?: boolean
      promptVersion?: string
    },
  ) {
    await this.get(scope, id)
    await this.db.runStep.updateMany({
      where: { ...tenantWhere(scope), runId: id, status: 'STARTED' },
      data: {
        status: 'FAILED',
        completedAt: this.context.clock.now(),
        output: { code: 'run_ended_before_step_completed' },
      },
    })
    return this.db.run.update({
      where: { id },
      data: { ...data, summary: redactString(data.summary), completedAt: this.context.clock.now() },
    })
  }

  async dashboard(scope: TenantScope, principal: Principal) {
    const visible = { ...tenantWhere(scope), ...conversationVisibility(principal) }
    const groups = await this.db.conversation.groupBy({
      by: ['status'],
      where: visible,
      _count: true,
    })
    const slaRisk = await this.db.conversation.count({
      where: {
        ...visible,
        status: { in: ['OPEN', 'PENDING', 'AWAITING_CUSTOMER'] },
        slaDueAt: { lte: new Date(this.context.clock.epochMs() + 3_600_000) },
      },
    })
    const runs = await this.db.run.groupBy({
      by: ['status'],
      where: {
        ...tenantWhere(scope),
        conversation: {
          AND: [conversationVisibility(principal), conversationVisibility(principal, 'run:read')],
        },
      },
      _count: true,
      _sum: { tokenCount: true, costCredits: true },
    })
    return {
      conversations: groups.map((g) => ({ status: g.status, count: g._count })),
      slaRisk,
      runs: runs.map((g) => ({
        status: g.status,
        count: g._count,
        tokens: g._sum.tokenCount ?? 0,
        costCredits: g._sum.costCredits ?? 0,
      })),
    }
  }

  async tickets(
    scope: TenantScope,
    principal: Principal,
    filters: Omit<Filters, 'status'> & {
      status?: string
      priority?: string
      search?: string
      slaRisk?: boolean
    },
    page: PaginationParams,
  ) {
    const runFilters = {
      category: filters.category,
      rootCause: filters.rootCause,
      promptVersion: filters.promptVersion,
      ...(filters.confidence
        ? {
            confidence:
              filters.confidence === 'low'
                ? { lt: 0.6 }
                : filters.confidence === 'medium'
                  ? { gte: 0.6, lt: 0.85 }
                  : { gte: 0.85 },
          }
        : {}),
    }
    const rows = await this.db.conversation.findMany({
      where: {
        ...tenantWhere(scope),
        ...conversationVisibility(principal),
        ...(filters.status
          ? { status: filters.status as Prisma.EnumConversationStatusFilter }
          : {}),
        ...(filters.priority ? { priority: filters.priority as Prisma.EnumPriorityFilter } : {}),
        ...(filters.search ? { subject: { contains: filters.search, mode: 'insensitive' } } : {}),
        ...(filters.slaRisk
          ? {
              status: { in: ['OPEN', 'PENDING', 'AWAITING_CUSTOMER'] },
              slaDueAt: { lte: new Date(this.context.clock.epochMs() + 3_600_000) },
            }
          : {}),
        ...(Object.values(runFilters).some((value) => value !== undefined)
          ? { runs: { some: runFilters } }
          : {}),
      },
      ...toPrismaArgs(page),
      select: {
        id: true,
        subject: true,
        status: true,
        priority: true,
        channel: true,
        queueId: true,
        workspaceId: true,
        customerId: true,
        slaDueAt: true,
        openedAt: true,
        runs: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: {
            id: true,
            status: true,
            category: true,
            rootCause: true,
            confidence: true,
            mode: true,
          },
        },
      },
    })
    return JSON.parse(JSON.stringify(toPage(rows, page.limit))) as unknown
  }
}
