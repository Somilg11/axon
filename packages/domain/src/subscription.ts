import { StateMachine, type TransitionMap } from '@axon/core'

export const SUBSCRIPTION_STATUSES = [
  'TRIALING',
  'ACTIVE',
  'PAST_DUE',
  'PAUSED',
  'CANCELLED',
  'EXPIRED',
] as const

export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number]

const TRANSITIONS: TransitionMap<SubscriptionStatus> = {
  TRIALING: ['ACTIVE', 'CANCELLED', 'EXPIRED'],
  ACTIVE: ['PAST_DUE', 'PAUSED', 'CANCELLED'],
  // Recovery from PAST_DUE is the whole point of dunning — a successful
  // payment must be able to bring a subscription back.
  PAST_DUE: ['ACTIVE', 'CANCELLED', 'EXPIRED'],
  PAUSED: ['ACTIVE', 'CANCELLED'],
  CANCELLED: [],
  EXPIRED: [],
}

export const subscriptionStateMachine = new StateMachine<SubscriptionStatus, void>({
  name: 'subscription',
  transitions: TRANSITIONS,
})
