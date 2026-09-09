import { StateMachine, type TransitionMap } from '@axon/core'

export const SHIPMENT_STATUSES = [
  'PENDING',
  'PICKED_UP',
  'IN_TRANSIT',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'FAILED',
  'RETURNED',
] as const

export type ShipmentStatus = (typeof SHIPMENT_STATUSES)[number]

const TRANSITIONS: TransitionMap<ShipmentStatus> = {
  PENDING: ['PICKED_UP', 'FAILED'],
  PICKED_UP: ['IN_TRANSIT', 'FAILED'],
  IN_TRANSIT: ['OUT_FOR_DELIVERY', 'FAILED', 'RETURNED'],
  // A failed delivery attempt goes back out; carriers retry, and modelling that
  // as terminal makes every second-attempt delivery an invalid transition.
  OUT_FOR_DELIVERY: ['DELIVERED', 'FAILED', 'RETURNED'],
  DELIVERED: ['RETURNED'],
  FAILED: ['OUT_FOR_DELIVERY', 'RETURNED'],
  RETURNED: [],
}

export const shipmentStateMachine = new StateMachine<ShipmentStatus, void>({
  name: 'shipment',
  transitions: TRANSITIONS,
})

/** Statuses where the parcel is with the carrier and cannot be recalled. */
export const IN_FLIGHT_SHIPMENT_STATUSES: readonly ShipmentStatus[] = [
  'PICKED_UP',
  'IN_TRANSIT',
  'OUT_FOR_DELIVERY',
]

export function isShipmentInFlight(status: ShipmentStatus): boolean {
  return IN_FLIGHT_SHIPMENT_STATUSES.includes(status)
}

/**
 * A shipment that has gone quiet. The "where is my order" ticket is defined by
 * silence, not by status — an IN_TRANSIT parcel whose last checkpoint is nine
 * days old looks perfectly healthy in the status column.
 */
export function isShipmentStalled(
  status: ShipmentStatus,
  lastCheckpointAt: Date | null,
  now: Date,
  stallDays = 3,
): boolean {
  if (!isShipmentInFlight(status)) return false
  if (!lastCheckpointAt) return true
  return now.getTime() - lastCheckpointAt.getTime() > stallDays * 24 * 60 * 60 * 1000
}
