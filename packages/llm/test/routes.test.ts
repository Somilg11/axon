import { describe, expect, it } from 'vitest'
import { ROUTES, routeFor } from '../src/routes.js'
import { isPriced } from '../src/pricing.js'
import type { AgentStep } from '../src/types.js'

const STEPS: AgentStep[] = [
  'triage',
  'investigation',
  'knowledge',
  'resolution',
  'verification',
  'qa',
]

describe('routing table', () => {
  it('covers every agent step with at least one fallback', () => {
    for (const step of STEPS) {
      expect(ROUTES[step].length).toBeGreaterThanOrEqual(2)
    }
  })

  it('never falls back to the same provider — outages are provider-wide', () => {
    for (const step of STEPS) {
      const providers = ROUTES[step].map((ref) => ref.provider)
      expect(new Set(providers).size).toBe(providers.length)
    }
  })

  it('prices every routed model, so no route bills at the pessimistic fallback', () => {
    for (const step of STEPS) {
      for (const ref of ROUTES[step]) expect(isPriced(ref.model)).toBe(true)
    }
  })

  it('honours a per-tenant model override', () => {
    const override = [{ provider: 'openai' as const, model: 'gpt-4.1', label: 'override' }]
    expect(routeFor('triage', override)).toEqual(override)
    expect(routeFor('triage', [])).toEqual(ROUTES.triage)
  })
})
