import { describe, expect, it } from 'vitest'
import { REDACTED, maskTail, redact, redactString } from '../src/redact.js'

describe('redact', () => {
  it('redacts by key name regardless of value', () => {
    expect(redact({ password: 'hunter2', api_key: 'k' })).toEqual({
      password: REDACTED,
      api_key: REDACTED,
    })
  })

  it('redacts by value shape inside free text', () => {
    expect(redactString('mail me at a.b@c.io')).toBe('mail me at [EMAIL]')
    expect(redactString('call 9876543210 please')).toBe('call [PHONE] please')
  })

  it('only redacts card-shaped runs that pass Luhn', () => {
    expect(redactString('card 4111 1111 1111 1111')).toContain('[CARD]')
    // An order reference, not a card — must survive, or logs go blind.
    expect(redactString('ref 1234567890123456')).toBe('ref 1234567890123456')
  })

  it('preserves structure and handles cycles', () => {
    const node: Record<string, unknown> = { name: 'ok' }
    node.self = node
    const out = redact(node) as Record<string, unknown>
    expect(out.name).toBe('ok')
    expect(out.self).toBe('[CIRCULAR]')
  })

  it('allowKeys overrides key matching', () => {
    expect(redact({ token: 'x' }, { allowKeys: ['token'] })).toEqual({ token: 'x' })
  })

  it('masks all but the last four', () => {
    expect(maskTail('4111111111111111')).toBe('************1111')
  })
})
