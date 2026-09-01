import { describe, expect, it } from 'vitest'
import { LlmError, classifyProviderError } from '../src/errors.js'

describe('classifyProviderError', () => {
  it('classifies transport failures for failover', () => {
    expect(classifyProviderError({ statusCode: 429 })).toBe('rate_limit')
    expect(classifyProviderError({ statusCode: 503 })).toBe('server_error')
    expect(classifyProviderError({ name: 'AbortError' })).toBe('timeout')
  })

  it('classifies our own bugs so they do NOT fail over', () => {
    expect(classifyProviderError({ statusCode: 400 })).toBe('bad_request')
    expect(classifyProviderError({ name: 'AI_NoObjectGeneratedError' })).toBe('schema_parse')
  })
})

describe('LlmError', () => {
  it('fails over on provider unavailability', () => {
    const error = new LlmError({
      provider: 'anthropic',
      model: 'claude-opus-5',
      kind: 'rate_limit',
      message: 'slow down',
    })
    expect(error.shouldFailover).toBe(true)
    expect(error.retryable).toBe(true)
  })

  it('does not fail over on a schema parse failure — that is a prompt bug', () => {
    const error = new LlmError({
      provider: 'anthropic',
      model: 'claude-opus-5',
      kind: 'schema_parse',
      message: 'no object generated',
    })
    expect(error.shouldFailover).toBe(false)
  })
})
