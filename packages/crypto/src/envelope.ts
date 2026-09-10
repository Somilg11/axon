/**
 * Envelope encryption with per-tenant data keys (docs/axon.md §8.5 layer 3).
 *
 *   master key (env / KMS)  ──wraps──►  tenant DEK (stored, wrapped)
 *                                            └──encrypts──► field ciphertext
 *
 * The point is not secrecy at rest — the database already has that. The point
 * is **crypto-shredding**: when a tenant exercises deletion, destroying one
 * wrapped DEK makes every ciphertext belonging to them unrecoverable
 * *everywhere at once*, including in backups and cold archives where physical
 * deletion is impractical (§13.2). Row-by-row deletion cannot make that promise,
 * and a deletion certificate that quietly excludes backups is not a certificate.
 *
 * Proving this path now rather than in Phase 13 is deliberate: retrofitting
 * per-tenant keys onto an encrypted corpus means re-encrypting everything.
 *
 * AES-256-GCM throughout — authenticated, so a tampered ciphertext fails to
 * decrypt rather than returning plausible garbage.
 */
import { createCipheriv, createDecipheriv, randomBytes, timingSafeEqual } from 'node:crypto'
import { ConfigurationError, InternalError } from '@axon/core'

const ALGORITHM = 'aes-256-gcm'
const KEY_BYTES = 32
const IV_BYTES = 12 // GCM standard; 96 bits is the only size with a proof
const TAG_BYTES = 16

/**
 * Version prefix on every ciphertext.
 *
 * Key rotation and algorithm migration both need to read old ciphertext while
 * writing new. Without a version byte the only migration is "decrypt everything
 * during a maintenance window", which for a tenant's full history is not a
 * window anyone will grant you.
 */
const FORMAT_VERSION = 1

export interface WrappedKey {
  /** Base64. The DEK, encrypted under the master key. */
  ciphertext: string
  /** Which master key wrapped it, so rotation can find what to re-wrap. */
  masterKeyId: string
}

export class MasterKey {
  private readonly key: Buffer
  readonly id: string

  private constructor(key: Buffer, id: string) {
    this.key = key
    this.id = id
  }

  /**
   * Loads from a base64 environment value.
   *
   * In production this is a KMS handle rather than raw bytes; the interface is
   * the same, which is why callers never see the key material.
   */
  static fromBase64(value: string, id = 'env-v1'): MasterKey {
    const key = Buffer.from(value, 'base64')
    if (key.length !== KEY_BYTES) {
      throw new ConfigurationError(
        `Master encryption key must be ${KEY_BYTES} bytes, got ${key.length}.`,
      )
    }
    return new MasterKey(key, id)
  }

  /** Generates a fresh data key and returns it both usable and wrapped. */
  generateDataKey(): { plaintext: Buffer; wrapped: WrappedKey } {
    const plaintext = randomBytes(KEY_BYTES)
    return { plaintext, wrapped: this.wrap(plaintext) }
  }

  wrap(dataKey: Buffer): WrappedKey {
    return { ciphertext: encryptWith(this.key, dataKey), masterKeyId: this.id }
  }

  unwrap(wrapped: WrappedKey): Buffer {
    if (wrapped.masterKeyId !== this.id) {
      throw new InternalError(
        `Data key was wrapped with master key "${wrapped.masterKeyId}" but "${this.id}" is loaded.`,
        undefined,
        { expected: this.id, actual: wrapped.masterKeyId },
      )
    }
    return decryptWith(this.key, wrapped.ciphertext)
  }
}

/**
 * A tenant's data key, ready to use.
 *
 * Holds key material in memory, so it is created per request or per run and
 * never cached across tenants — a single mutable cache keyed by tenant is one
 * off-by-one from encrypting tenant A's data with tenant B's key.
 */
export class DataKey {
  constructor(private readonly key: Buffer) {}

  encrypt(plaintext: string): string {
    return encryptWith(this.key, Buffer.from(plaintext, 'utf8'))
  }

  decrypt(ciphertext: string): string {
    return decryptWith(this.key, ciphertext).toString('utf8')
  }

  /** Null-safe, because most encrypted columns are nullable. */
  encryptNullable(plaintext: string | null | undefined): string | null {
    return plaintext === null || plaintext === undefined ? null : this.encrypt(plaintext)
  }

  decryptNullable(ciphertext: string | null | undefined): string | null {
    return ciphertext === null || ciphertext === undefined ? null : this.decrypt(ciphertext)
  }
}

/** Layout: version(1) ‖ iv(12) ‖ tag(16) ‖ ciphertext, base64-encoded. */
function encryptWith(key: Buffer, plaintext: Buffer): string {
  const iv = randomBytes(IV_BYTES)
  const cipher = createCipheriv(ALGORITHM, key, iv)
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()])
  const tag = cipher.getAuthTag()

  return Buffer.concat([Buffer.from([FORMAT_VERSION]), iv, tag, encrypted]).toString('base64')
}

function decryptWith(key: Buffer, encoded: string): Buffer {
  const raw = Buffer.from(encoded, 'base64')
  if (raw.length < 1 + IV_BYTES + TAG_BYTES) {
    throw new InternalError('Ciphertext is truncated or malformed.')
  }

  const version = raw[0]
  if (version !== FORMAT_VERSION) {
    throw new InternalError(`Unsupported ciphertext format version ${version}.`, undefined, {
      version,
    })
  }

  const iv = raw.subarray(1, 1 + IV_BYTES)
  const tag = raw.subarray(1 + IV_BYTES, 1 + IV_BYTES + TAG_BYTES)
  const ciphertext = raw.subarray(1 + IV_BYTES + TAG_BYTES)

  const decipher = createDecipheriv(ALGORITHM, key, iv)
  decipher.setAuthTag(tag)
  // GCM authentication failure throws here — a tampered ciphertext cannot
  // decrypt to plausible-looking data.
  return Buffer.concat([decipher.update(ciphertext), decipher.final()])
}

/** Constant-time comparison for anything secret-shaped. */
export function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a, 'utf8')
  const right = Buffer.from(b, 'utf8')
  // Length is not secret, but timingSafeEqual throws on a mismatch, so it is
  // checked first and the comparison still runs in constant time for equal
  // lengths — which is the case that matters.
  if (left.length !== right.length) return false
  return timingSafeEqual(left, right)
}
