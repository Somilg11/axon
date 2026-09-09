import { describe, expect, it } from 'vitest'
import { isShipmentStalled, shipmentStateMachine } from '../src/shipment.js'

const NOW = new Date('2026-09-09T10:00:00Z')
const daysBefore = (d: number) => new Date(NOW.getTime() - d * 24 * 60 * 60 * 1000)

describe('shipment', () => {
  it('lets a failed delivery attempt go back out', () => {
    // Carriers retry. Modelling FAILED as terminal makes every second-attempt
    // delivery an invalid transition.
    expect(shipmentStateMachine.canTransition('FAILED', 'OUT_FOR_DELIVERY')).toBe(true)
  })

  it('detects a stalled parcel that still looks healthy by status', () => {
    expect(isShipmentStalled('IN_TRANSIT', daysBefore(9), NOW)).toBe(true)
    expect(isShipmentStalled('IN_TRANSIT', daysBefore(1), NOW)).toBe(false)
  })

  it('treats a missing checkpoint as stalled', () => {
    expect(isShipmentStalled('IN_TRANSIT', null, NOW)).toBe(true)
  })

  it('does not call a delivered parcel stalled', () => {
    expect(isShipmentStalled('DELIVERED', daysBefore(30), NOW)).toBe(false)
  })
})
