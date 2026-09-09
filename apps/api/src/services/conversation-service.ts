/**
 * Conversations and messages.
 *
 * Message bodies are stored twice: verbatim in `body`, and scrubbed in
 * `redactedBody`. The scrub happens on WRITE, not on read, for the same reason
 * logging scrubs at the emitter — a redaction that runs at read time is one
 * forgotten call site away from leaking, and by then the raw text is already in
 * an export, a cache, and a prompt.
 */
import { NotFoundError, newId, redactString } from '@axon/core'
import { tenantWhere, type Prisma, type TenantScope } from '@axon/db'
import { conversationStateMachine, type ConversationStatus } from '@axon/domain'
import type { ServiceContext } from './context.js'
import { toConversation, toMessage } from './serializers.js'
import { mapPage, toPage, toPrismaArgs, type PaginationParams } from '../lib/pagination.js'

export interface CreateConversationInput {
  customerId?: string
  channel: 'WEB_CHAT' | 'EMAIL' | 'FRESHDESK' | 'ZENDESK' | 'API'
  externalTicketId?: string
  subject?: string
  priority?: 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT'
  body: string
}

export class ConversationService {
  constructor(private readonly context: ServiceContext) {}

  private get prisma() {
    return this.context.prisma
  }

  async list(
    scope: TenantScope,
    filters: { status?: string; channel?: string; priority?: string; customerId?: string },
    page: PaginationParams,
  ) {
    const where: Prisma.ConversationWhereInput = {
      ...tenantWhere(scope),
      ...(filters.status ? { status: filters.status as Prisma.EnumConversationStatusFilter } : {}),
      ...(filters.channel ? { channel: filters.channel as Prisma.EnumChannelTypeFilter } : {}),
      ...(filters.priority ? { priority: filters.priority as Prisma.EnumPriorityFilter } : {}),
      ...(filters.customerId ? { customerId: filters.customerId } : {}),
    }
    const rows = await this.prisma.conversation.findMany({ where, ...toPrismaArgs(page) })
    return mapPage(toPage(rows, page.limit), toConversation)
  }

  async getOrThrow(scope: TenantScope, conversationId: string) {
    const conversation = await this.prisma.conversation.findFirst({
      where: { id: conversationId, ...tenantWhere(scope) },
    })
    if (!conversation) throw new NotFoundError('Conversation', conversationId)
    return conversation
  }

  async detail(scope: TenantScope, conversationId: string, options: { unmaskPii?: boolean } = {}) {
    const conversation = await this.getOrThrow(scope, conversationId)
    const messages = await this.prisma.message.findMany({
      where: { conversationId, ...tenantWhere(scope) },
      orderBy: { sentAt: 'asc' },
    })

    const allowed = conversationStateMachine.allowedFrom(conversation.status)

    return {
      ...toConversation(conversation),
      messages: messages.map((message) => toMessage(message, options)),
      messageCount: messages.length,
      allowedTransitions: [...allowed],
      actions: allowed.map((to) => ({ action: `transition:${to}`, allowed: true })),
    }
  }

  async create(scope: TenantScope, input: CreateConversationInput) {
    const now = this.context.clock.now()
    const conversationId = newId('cnv')

    return this.prisma.$transaction(async (tx) => {
      const conversation = await tx.conversation.create({
        data: {
          id: conversationId,
          organizationId: scope.organizationId,
          workspaceId: scope.workspaceId!,
          customerId: input.customerId ?? null,
          channel: input.channel,
          externalTicketId: input.externalTicketId ?? null,
          subject: input.subject ?? null,
          priority: input.priority ?? 'NORMAL',
          status: 'OPEN',
          openedAt: now,
        },
      })

      await tx.message.create({
        data: {
          id: newId('msg'),
          organizationId: scope.organizationId,
          workspaceId: scope.workspaceId!,
          conversationId: conversation.id,
          direction: 'INBOUND',
          authorType: 'CUSTOMER',
          authorId: input.customerId ?? null,
          body: input.body,
          redactedBody: redactString(input.body),
          sentAt: now,
        },
      })

      return toConversation(conversation)
    })
  }

  async addMessage(
    scope: TenantScope,
    conversationId: string,
    input: {
      direction: 'INBOUND' | 'OUTBOUND' | 'INTERNAL'
      authorType: 'CUSTOMER' | 'HUMAN_AGENT' | 'AGENT' | 'SYSTEM'
      authorId?: string
      body: string
    },
  ) {
    const conversation = await this.getOrThrow(scope, conversationId)
    const now = this.context.clock.now()

    return this.prisma.$transaction(async (tx) => {
      const message = await tx.message.create({
        data: {
          id: newId('msg'),
          organizationId: scope.organizationId,
          workspaceId: scope.workspaceId!,
          conversationId: conversation.id,
          direction: input.direction,
          authorType: input.authorType,
          authorId: input.authorId ?? null,
          body: input.body,
          redactedBody: redactString(input.body),
          sentAt: now,
        },
      })

      // A customer replying to a resolved ticket reopens it. Modelled as a
      // transition rather than a new conversation because reopen rate within
      // 72h is a headline quality metric (§11.1) — and it is unmeasurable if a
      // reopen looks like a fresh ticket.
      if (input.direction === 'INBOUND' && conversation.status === 'RESOLVED') {
        await tx.conversation.update({
          where: { id: conversation.id },
          data: { status: 'OPEN', closedAt: null },
        })
      }

      return toMessage(message)
    })
  }

  async updateStatus(scope: TenantScope, conversationId: string, next: ConversationStatus) {
    const conversation = await this.getOrThrow(scope, conversationId)
    conversationStateMachine.assert(conversation.status, next, undefined)

    const now = this.context.clock.now()
    const updated = await this.prisma.conversation.update({
      where: { id: conversation.id },
      data: {
        status: next,
        closedAt: next === 'CLOSED' || next === 'RESOLVED' ? now : null,
      },
    })
    return toConversation(updated)
  }
}
