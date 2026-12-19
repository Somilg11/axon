/**
 * Database row → API resource.
 *
 * Kept in one place because the mapping is where PII leaks happen. A field is
 * exposed here or it is not exposed at all; there is no "the handler forgot to
 * strip it" path.
 */
import type {
  Conversation,
  Customer,
  Message,
  Order,
  Payment,
  Refund,
  Shipment,
  Transaction,
  WebhookDelivery,
} from '@axon/db'
import { maskTail } from '@axon/core'

const iso = (value: Date | null | undefined) => (value ? value.toISOString() : null)
const isoRequired = (value: Date) => value.toISOString()

export function toCustomer(row: Customer, options: { unmaskPii?: boolean } = {}) {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    externalRef: row.externalRef,
    name: row.name,
    // Phase 2 gates this on the `pii_access` attribute and writes an audit row
    // when it is unmasked. Until then it is masked for everyone, which is the
    // safe direction to be wrong in.
    email: row.email ? (options.unmaskPii ? row.email : maskEmail(row.email)) : null,
    vip: row.vip,
    attributes: (row.attributes ?? {}) as Record<string, unknown>,
    createdAt: isoRequired(row.createdAt),
    updatedAt: isoRequired(row.updatedAt),
  }
}

function maskEmail(email: string): string {
  const [local, domain] = email.split('@')
  if (!local || !domain) return '[REDACTED]'
  return `${local.slice(0, 1)}${'*'.repeat(Math.max(1, local.length - 1))}@${domain}`
}

export function toOrder(row: Order) {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    customerId: row.customerId,
    externalRef: row.externalRef,
    status: row.status,
    amountMinor: row.amountMinor,
    currency: row.currency,
    digitalGoods: row.digitalGoods,
    items: (row.itemsJson ?? []) as Array<{ sku: string; qty: number; amountMinor: number }>,
    placedAt: isoRequired(row.placedAt),
    deliveredAt: iso(row.deliveredAt),
    createdAt: isoRequired(row.createdAt),
    updatedAt: isoRequired(row.updatedAt),
  }
}

export function toPayment(row: Payment) {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    orderId: row.orderId,
    externalRef: row.externalRef,
    status: row.status,
    amountMinor: row.amountMinor,
    currency: row.currency,
    method: row.method,
    // Card data never enters a prompt or a log; last four is the most that
    // ever leaves this function (§13.1).
    cardLast4: row.cardLast4 ? maskTail(row.cardLast4, 4) : null,
    capturedAt: iso(row.capturedAt),
    failureReason: row.failureReason,
    createdAt: isoRequired(row.createdAt),
    updatedAt: isoRequired(row.updatedAt),
  }
}

export function toTransaction(row: Transaction) {
  return {
    id: row.id,
    type: row.type,
    amountMinor: row.amountMinor,
    currency: row.currency,
    externalRef: row.externalRef,
    occurredAt: isoRequired(row.occurredAt),
  }
}

export function toRefund(row: Refund) {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    orderId: row.orderId,
    paymentId: row.paymentId,
    status: row.status,
    amountMinor: row.amountMinor,
    currency: row.currency,
    reason: row.reason,
    processedAt: iso(row.processedAt),
    createdAt: isoRequired(row.createdAt),
    updatedAt: isoRequired(row.updatedAt),
  }
}

export function toShipment(row: Shipment) {
  return {
    id: row.id,
    orderId: row.orderId,
    carrier: row.carrier,
    trackingRef: row.trackingRef,
    status: row.status,
    shippedAt: iso(row.shippedAt),
    deliveredAt: iso(row.deliveredAt),
    lastCheckpointAt: iso(row.lastCheckpointAt),
    expectedBy: iso(row.expectedBy),
  }
}

export function toWebhookDelivery(row: WebhookDelivery) {
  return {
    id: row.id,
    paymentId: row.paymentId,
    event: row.event,
    status: row.status,
    attempts: row.attempts,
    lastError: row.lastError,
    lastAttemptAt: iso(row.lastAttemptAt),
    deliveredAt: iso(row.deliveredAt),
  }
}

export function toConversation(row: Conversation) {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    customerId: row.customerId,
    channel: row.channel,
    externalTicketId: row.externalTicketId,
    subject: row.subject,
    status: row.status,
    priority: row.priority,
    // Exposed because authority over a ticket flows through its queue and its
    // assignee (§8.4); a caller cannot evaluate that without seeing them.
    queueId: row.queueId,
    assigneeId: row.assigneeId,
    slaDueAt: iso(row.slaDueAt),
    openedAt: isoRequired(row.openedAt),
    closedAt: iso(row.closedAt),
    createdAt: isoRequired(row.createdAt),
    updatedAt: isoRequired(row.updatedAt),
  }
}

export function toMessage(row: Message, options: { unmaskPii?: boolean } = {}) {
  const useRedacted = !options.unmaskPii && row.redactedBody !== null
  return {
    id: row.id,
    conversationId: row.conversationId,
    direction: row.direction,
    authorType: row.authorType,
    authorId: row.authorId,
    body: useRedacted ? row.redactedBody! : row.body,
    redacted: useRedacted,
    attachments: (row.attachments ?? []) as Array<Record<string, unknown>>,
    sentAt: isoRequired(row.sentAt),
  }
}
