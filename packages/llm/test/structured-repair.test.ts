import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NoObjectGeneratedError, generateObject } from 'ai'
import { z } from 'zod'
import { LlmClient } from '../src/client.js'
import { ProviderRegistry } from '../src/providers.js'

vi.mock('ai', async (original) => ({
  ...(await original<typeof import('ai')>()),
  generateObject: vi.fn(),
}))
const generate = vi.mocked(generateObject)
const schema = z.object({ category: z.string() })
function malformed() {
  return new NoObjectGeneratedError({
    message: 'Invalid category',
    text: 'customer@example.com',
    response: { id: 'response', timestamp: new Date(), modelId: 'test' },
    usage: { promptTokens: 100, completionTokens: 20, totalTokens: 120 },
    finishReason: 'stop',
  })
}
const options = {
  step: 'triage' as const,
  schema,
  system: 'Classify',
  prompt: 'Ticket',
  promptVersion: 'test/1',
}

describe('structured output repair', () => {
  beforeEach(() => {
    generate.mockReset()
  })
  it('repairs once with schema feedback and counts both generations', async () => {
    generate.mockRejectedValueOnce(malformed()).mockResolvedValueOnce({
      object: { category: 'PAYMENT' },
      usage: { promptTokens: 110, completionTokens: 15 },
    } as never)
    const client = new LlmClient({
      registry: new ProviderRegistry({ openaiApiKey: 'test' }),
      attemptsPerModel: 1,
    })
    const result = await client.generateStructured(options)
    expect(generate).toHaveBeenCalledTimes(2)
    expect(generate.mock.calls[1]?.[0].prompt).toContain('schema')
    expect(generate.mock.calls[1]?.[0].prompt).not.toContain('customer@example.com')
    expect(result.metadata.usage.totalTokens).toBe(245)
  })
  it('stops after one repair and preserves spent tokens on the failure', async () => {
    generate.mockRejectedValue(malformed())
    const client = new LlmClient({
      registry: new ProviderRegistry({ openaiApiKey: 'test' }),
      attemptsPerModel: 1,
    })
    let failure: unknown
    try {
      await client.generateStructured(options)
    } catch (error) {
      failure = error
    }
    expect((failure as { kind: string }).kind).toBe('schema_parse')
    expect(
      (failure as { metadata: { usage: { totalTokens: number } } }).metadata.usage.totalTokens,
    ).toBe(240)
    expect(generate).toHaveBeenCalledTimes(2)
  })
})
