import { describe, expect, it } from 'vitest'
import { randomBytes } from 'node:crypto'
import { DataKey, MasterKey, safeEqual } from '../src/envelope.js'

const master = MasterKey.fromBase64(randomBytes(32).toString('base64'))

describe('envelope encryption', () => {
  it('round-trips a value through a wrapped data key', () => {
    const { plaintext, wrapped } = master.generateDataKey()
    const key = new DataKey(plaintext)
    const ciphertext = key.encrypt('customer@example.com')

    expect(ciphertext).not.toContain('customer@example.com')
    expect(new DataKey(master.unwrap(wrapped)).decrypt(ciphertext)).toBe('customer@example.com')
  })

  it('produces different ciphertext for the same plaintext', () => {
    // A deterministic ciphertext leaks equality: an attacker learns which rows
    // share a value without decrypting anything.
    const key = new DataKey(master.generateDataKey().plaintext)
    expect(key.encrypt('same')).not.toBe(key.encrypt('same'))
  })

  it('refuses to decrypt tampered ciphertext instead of returning garbage', () => {
    const key = new DataKey(master.generateDataKey().plaintext)
    const ciphertext = key.encrypt('sensitive')

    const raw = Buffer.from(ciphertext, 'base64')
    raw[raw.length - 1] = (raw.at(-1)! ^ 0xff) & 0xff
    // GCM authenticates; without it a flipped bit would decrypt to plausible
    // nonsense that downstream code would happily use.
    expect(() => key.decrypt(raw.toString('base64'))).toThrow()
  })

  it('cannot decrypt with another tenant’s key', () => {
    const alpha = new DataKey(master.generateDataKey().plaintext)
    const beta = new DataKey(master.generateDataKey().plaintext)
    expect(() => beta.decrypt(alpha.encrypt('alpha data'))).toThrow()
  })

  it('crypto-shreds: destroying the wrapped key makes ciphertext unrecoverable', () => {
    // The deletion promise of §13.2. Everything the tenant ever encrypted
    // becomes unreadable at once, including in backups.
    const { plaintext, wrapped } = master.generateDataKey()
    const ciphertext = new DataKey(plaintext).encrypt('to be forgotten')

    const shredded = { ...wrapped, ciphertext: '' }
    expect(() => master.unwrap(shredded)).toThrow()
    expect(ciphertext).not.toContain('to be forgotten')
  })

  it('rejects a data key wrapped by a different master key', () => {
    const other = MasterKey.fromBase64(randomBytes(32).toString('base64'), 'other-v1')
    const { wrapped } = other.generateDataKey()
    expect(() => master.unwrap(wrapped)).toThrow(/wrapped with master key/)
  })

  it('refuses a master key of the wrong length', () => {
    expect(() => MasterKey.fromBase64(randomBytes(16).toString('base64'))).toThrow(/32 bytes/)
  })

  it('carries a format version so keys can be rotated later', () => {
    const key = new DataKey(master.generateDataKey().plaintext)
    expect(Buffer.from(key.encrypt('x'), 'base64')[0]).toBe(1)
  })

  it('is null-safe for nullable columns', () => {
    const key = new DataKey(master.generateDataKey().plaintext)
    expect(key.encryptNullable(null)).toBeNull()
    expect(key.decryptNullable(undefined)).toBeNull()
  })
})

describe('safeEqual', () => {
  it('compares equal and unequal values', () => {
    expect(safeEqual('token', 'token')).toBe(true)
    expect(safeEqual('token', 'other')).toBe(false)
    expect(safeEqual('short', 'much longer value')).toBe(false)
  })
})
