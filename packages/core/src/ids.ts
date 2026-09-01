/**
 * Prefixed, sortable, opaque identifiers.
 *
 * Format: `<prefix>_<26-char Crockford base32 ULID>` e.g. `run_01JQ8Z...`
 *
 * Why not bare UUIDv4:
 *  - A prefix makes an id self-describing in a log line, a trace, and a support
 *    ticket — you never again ask "is this a run id or a step id".
 *  - ULIDs are lexicographically sortable by creation time, which makes them
 *    kind to B-tree indexes and to partitioned tables (docs/axon.md §18).
 *
 * Branded types stop a `WorkspaceId` being passed where a `RunId` belongs —
 * the single most common multi-tenant bug, caught at compile time.
 */
import { randomBytes } from 'node:crypto'

const ENCODING = '0123456789ABCDEFGHJKMNPQRSTVWXYZ' // Crockford base32, no I L O U
const RANDOM_LEN = 16
const TIME_LEN = 10

declare const brand: unique symbol
type Brand<T, B extends string> = T & { readonly [brand]: B }

export type OrganizationId = Brand<string, 'OrganizationId'>
export type WorkspaceId = Brand<string, 'WorkspaceId'>
export type UserId = Brand<string, 'UserId'>
export type ConversationId = Brand<string, 'ConversationId'>
export type MessageId = Brand<string, 'MessageId'>
export type CustomerId = Brand<string, 'CustomerId'>
export type OrderId = Brand<string, 'OrderId'>
export type PaymentId = Brand<string, 'PaymentId'>
export type RefundId = Brand<string, 'RefundId'>
export type RunId = Brand<string, 'RunId'>
export type RunStepId = Brand<string, 'RunStepId'>
export type ToolCallId = Brand<string, 'ToolCallId'>
export type RequestId = Brand<string, 'RequestId'>

export const ID_PREFIX = {
  organization: 'org',
  workspace: 'ws',
  user: 'usr',
  conversation: 'cnv',
  message: 'msg',
  customer: 'cus',
  order: 'ord',
  payment: 'pay',
  refund: 'ref',
  run: 'run',
  runStep: 'stp',
  toolCall: 'tc',
  request: 'req',
  idempotency: 'idm',
  auditLog: 'aud',
} as const

export type IdPrefix = (typeof ID_PREFIX)[keyof typeof ID_PREFIX]

function encodeTime(now: number): string {
  let time = now
  let out = ''
  for (let i = TIME_LEN - 1; i >= 0; i--) {
    const mod = time % 32
    out = ENCODING[mod]! + out
    time = (time - mod) / 32
  }
  return out
}

function encodeRandom(): string {
  const bytes = randomBytes(RANDOM_LEN)
  let out = ''
  for (let i = 0; i < RANDOM_LEN; i++) out += ENCODING[bytes[i]! % 32]!
  return out
}

/** Monotonic within a millisecond is not guaranteed; collision odds are ~2^-80. */
export function ulid(now = Date.now()): string {
  return encodeTime(now) + encodeRandom()
}

export function newId<P extends IdPrefix>(prefix: P, now = Date.now()): string {
  return `${prefix}_${ulid(now)}`
}

export const newOrganizationId = () => newId(ID_PREFIX.organization) as OrganizationId
export const newWorkspaceId = () => newId(ID_PREFIX.workspace) as WorkspaceId
export const newUserId = () => newId(ID_PREFIX.user) as UserId
export const newConversationId = () => newId(ID_PREFIX.conversation) as ConversationId
export const newMessageId = () => newId(ID_PREFIX.message) as MessageId
export const newCustomerId = () => newId(ID_PREFIX.customer) as CustomerId
export const newOrderId = () => newId(ID_PREFIX.order) as OrderId
export const newPaymentId = () => newId(ID_PREFIX.payment) as PaymentId
export const newRefundId = () => newId(ID_PREFIX.refund) as RefundId
export const newRunId = () => newId(ID_PREFIX.run) as RunId
export const newRunStepId = () => newId(ID_PREFIX.runStep) as RunStepId
export const newToolCallId = () => newId(ID_PREFIX.toolCall) as ToolCallId
export const newRequestId = () => newId(ID_PREFIX.request) as RequestId

const ID_PATTERN = /^[a-z]{2,4}_[0-9A-HJKMNP-TV-Z]{26}$/

export function isValidId(value: string, prefix?: IdPrefix): boolean {
  if (!ID_PATTERN.test(value)) return false
  return prefix ? value.startsWith(`${prefix}_`) : true
}

/** Extracts creation time — useful in forensics without a DB round trip. */
export function idTimestamp(value: string): Date | null {
  const body = value.split('_')[1]
  if (!body) return null
  let time = 0
  for (const char of body.slice(0, TIME_LEN)) {
    const index = ENCODING.indexOf(char)
    if (index < 0) return null
    time = time * 32 + index
  }
  return new Date(time)
}
