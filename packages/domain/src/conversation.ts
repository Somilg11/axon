import { StateMachine, type TransitionMap } from '@axon/core'

export const CONVERSATION_STATUSES = [
  'OPEN',
  'PENDING',
  'AWAITING_CUSTOMER',
  'RESOLVED',
  'CLOSED',
] as const

export type ConversationStatus = (typeof CONVERSATION_STATUSES)[number]

/**
 * `RESOLVED → OPEN` is the reopen path, and it is deliberate: a customer
 * replying to a resolved ticket must reopen it rather than start a new one.
 * Reopen rate within 72h is a headline quality metric (§11.1), and it is only
 * measurable if reopening is a modelled transition instead of a new row.
 */
const TRANSITIONS: TransitionMap<ConversationStatus> = {
  OPEN: ['PENDING', 'AWAITING_CUSTOMER', 'RESOLVED', 'CLOSED'],
  PENDING: ['OPEN', 'AWAITING_CUSTOMER', 'RESOLVED', 'CLOSED'],
  AWAITING_CUSTOMER: ['OPEN', 'PENDING', 'RESOLVED', 'CLOSED'],
  RESOLVED: ['OPEN', 'CLOSED'],
  CLOSED: [],
}

export const conversationStateMachine = new StateMachine<ConversationStatus, void>({
  name: 'conversation',
  transitions: TRANSITIONS,
})
