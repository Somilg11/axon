import { z } from 'zod'
import { conversationId, customerId, isoDateTime, workspaceId } from '../common/primitives.js'
import { availableAction, timestamps } from './common.js'

export const conversationStatus = z.enum([
  'OPEN',
  'PENDING',
  'AWAITING_CUSTOMER',
  'RESOLVED',
  'CLOSED',
])

export const channelType = z.enum(['WEB_CHAT', 'EMAIL', 'FRESHDESK', 'ZENDESK', 'API'])
export const priority = z.enum(['LOW', 'NORMAL', 'HIGH', 'URGENT'])
export const messageDirection = z.enum(['INBOUND', 'OUTBOUND', 'INTERNAL'])
export const authorType = z.enum(['CUSTOMER', 'HUMAN_AGENT', 'AGENT', 'SYSTEM'])

export const message = z.object({
  id: z.string(),
  conversationId,
  direction: messageDirection,
  authorType,
  authorId: z.string().nullable(),
  /**
   * Redacted by default. Unmasking requires `pii_access` and writes an audit
   * record naming the field and the reason (§9.3) — wired in Phase 2.
   */
  body: z.string(),
  redacted: z.boolean(),
  attachments: z.array(z.record(z.unknown())),
  sentAt: isoDateTime,
})

export const conversation = z
  .object({
    id: conversationId,
    workspaceId,
    customerId: customerId.nullable(),
    channel: channelType,
    externalTicketId: z.string().nullable(),
    subject: z.string().nullable(),
    status: conversationStatus,
    priority,
    queueId: z.string().nullable(),
    assigneeId: z.string().nullable(),
    slaDueAt: isoDateTime.nullable(),
    openedAt: isoDateTime,
    closedAt: isoDateTime.nullable(),
  })
  .merge(timestamps)

export const conversationDetail = conversation.extend({
  messages: z.array(message),
  messageCount: z.number().int(),
  allowedTransitions: z.array(conversationStatus),
  actions: z.array(availableAction),
})

export const createConversation = z.object({
  customerId: customerId.optional(),
  channel: channelType,
  externalTicketId: z.string().max(128).optional(),
  subject: z.string().max(500).optional(),
  priority: priority.default('NORMAL'),
  body: z.string().min(1).max(50_000).describe('The customer’s first message'),
})

export const createMessage = z.object({
  direction: messageDirection,
  authorType,
  authorId: z.string().optional(),
  body: z.string().min(1).max(50_000),
})

export const updateConversationStatus = z.object({
  status: conversationStatus,
  reason: z.string().max(500).optional(),
})

export const listConversationsQuery = z.object({
  status: conversationStatus.optional(),
  channel: channelType.optional(),
  priority: priority.optional(),
  customerId: customerId.optional(),
})

export type Conversation = z.infer<typeof conversation>
export type ConversationDetail = z.infer<typeof conversationDetail>
export type Message = z.infer<typeof message>
