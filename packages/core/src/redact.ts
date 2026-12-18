/**
 * PII redaction, applied AT THE EMITTER (docs/axon.md §13.2).
 *
 * Redacting downstream is a race you eventually lose: a log ships before the
 * scrubber runs, a crash dump bypasses it, a provider payload was already sent.
 * So every emitter — logger, tracer, audit writer, MCP gateway response path,
 * LLM prompt builder — runs values through here first.
 *
 * Two mechanisms, deliberately both:
 *  1. Key-based  — a field NAMED like a secret is redacted whatever it holds.
 *  2. Value-based — a value SHAPED like PII is redacted whatever it is called.
 * Key-based alone misses `{ note: "call me on 9876543210" }`; value-based alone
 * misses an opaque token. Defence in depth, cheaply.
 */

export const REDACTED = '[REDACTED]'

/** Field names redacted regardless of content. Matched case-insensitively, as substrings. */
export const SENSITIVE_KEY_PATTERNS: readonly string[] = [
  'password',
  'passwd',
  'secret',
  'token',
  'api_key',
  'apikey',
  'authorization',
  'auth',
  'cookie',
  'session',
  'credential',
  'private_key',
  'card_number',
  'cardnumber',
  'pan',
  'cvv',
  'cvc',
  'ssn',
  'aadhaar',
  'passport',
  'mfa_secret',
  'otp',
  'signature',
  'encryption_key',
  'dek',
]

/** Values shaped like PII, redacted wherever they appear — including free text. */
const VALUE_PATTERNS: ReadonlyArray<{ name: string; pattern: RegExp; replacement: string }> = [
  { name: 'bot_key', pattern: /axb_[A-Za-z0-9_-]{43}/g, replacement: '[API_KEY]' },
  { name: 'email', pattern: /[\w.+-]+@[\w-]+\.[\w.-]+/gi, replacement: '[EMAIL]' },
  // Card-like 13–19 digit runs, optionally separated. Luhn-checked below.
  { name: 'card', pattern: /\b(?:\d[ -]*?){13,19}\b/g, replacement: '[CARD]' },
  { name: 'phone_in', pattern: /\b(?:\+?91[-\s]?)?[6-9]\d{9}\b/g, replacement: '[PHONE]' },
  { name: 'ipv4', pattern: /\b(?:\d{1,3}\.){3}\d{1,3}\b/g, replacement: '[IP]' },
  { name: 'jwt', pattern: /\beyJ[\w-]+\.[\w-]+\.[\w-]+\b/g, replacement: '[JWT]' },
  { name: 'aadhaar', pattern: /\b\d{4}\s?\d{4}\s?\d{4}\b/g, replacement: '[AADHAAR]' },
  { name: 'axon_key', pattern: /\bax_(?:live|test)_[A-Za-z0-9]{16,}\b/g, replacement: '[API_KEY]' },
]

const MAX_DEPTH = 8
const MAX_STRING_LENGTH = 4_000

export interface RedactOptions {
  /** Extra key substrings to treat as sensitive for this call site. */
  additionalKeys?: readonly string[]
  /** Keys explicitly safe to keep — wins over key matching, never over value matching. */
  allowKeys?: readonly string[]
  maxDepth?: number
}

function isSensitiveKey(key: string, options: RedactOptions): boolean {
  const lower = key.toLowerCase()
  if (options.allowKeys?.some((k) => k.toLowerCase() === lower)) return false
  const patterns = options.additionalKeys
    ? [...SENSITIVE_KEY_PATTERNS, ...options.additionalKeys]
    : SENSITIVE_KEY_PATTERNS
  return patterns.some((p) => lower.includes(p))
}

function luhnValid(digits: string): boolean {
  let sum = 0
  let double = false
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = digits.charCodeAt(i) - 48
    if (d < 0 || d > 9) return false
    if (double) {
      d *= 2
      if (d > 9) d -= 9
    }
    sum += d
    double = !double
  }
  return sum % 10 === 0
}

/** Redacts PII inside a free-text string. */
export function redactString(input: string): string {
  let output = input.length > MAX_STRING_LENGTH ? input.slice(0, MAX_STRING_LENGTH) + '…' : input
  for (const { name, pattern, replacement } of VALUE_PATTERNS) {
    output = output.replace(pattern, (match) => {
      // Only redact card-shaped runs that actually pass Luhn — otherwise every
      // order id and timestamp in the corpus becomes [CARD] and logs go blind.
      if (name === 'card') {
        const digits = match.replace(/\D/g, '')
        if (digits.length < 13 || digits.length > 19 || !luhnValid(digits)) return match
      }
      return replacement
    })
  }
  return output
}

/** Deep-redacts an arbitrary value. Structure-preserving, cycle-safe, depth-capped. */
export function redact<T>(value: T, options: RedactOptions = {}): T {
  return redactValue(value, options, 0, new WeakSet()) as T
}

function redactValue(
  value: unknown,
  options: RedactOptions,
  depth: number,
  seen: WeakSet<object>,
): unknown {
  const maxDepth = options.maxDepth ?? MAX_DEPTH
  if (depth > maxDepth) return '[TRUNCATED]'
  if (value === null || value === undefined) return value

  switch (typeof value) {
    case 'string':
      return redactString(value)
    case 'number':
    case 'boolean':
    case 'bigint':
      return value
    case 'function':
      return '[FUNCTION]'
    case 'symbol':
      return '[SYMBOL]'
  }

  if (value instanceof Date) return value.toISOString()
  if (value instanceof Error) {
    return { name: value.name, message: redactString(value.message) }
  }
  if (typeof value === 'object') {
    if (seen.has(value as object)) return '[CIRCULAR]'
    seen.add(value as object)
  }
  if (Array.isArray(value)) {
    return value.map((item) => redactValue(item, options, depth + 1, seen))
  }

  const out: Record<string, unknown> = {}
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    out[key] = isSensitiveKey(key, options) ? REDACTED : redactValue(item, options, depth + 1, seen)
  }
  return out
}

/** Last-4 only. Card data never enters a prompt or a log (docs/axon.md §13.1). */
export function maskTail(value: string, visible = 4): string {
  if (value.length <= visible) return '*'.repeat(value.length)
  return '*'.repeat(value.length - visible) + value.slice(-visible)
}
