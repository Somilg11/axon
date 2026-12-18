import { it, expect, vi, afterEach } from 'vitest'
import { selectPublicEvidence, meterAttempt, type PilotAttempt } from '../src/pilot.js'
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})
it('bounds public provider failover, validates IDs and excludes paid fallbacks', async () => {
  vi.stubEnv('AXON_BOT_MODE', 'public')
  for (const name of ['GEMINI', 'GROQ', 'OPENAI']) vi.stubEnv('AXON_BOT_' + name + '_KEY', 'test')
  const response = (id: string) =>
    Response.json({ choices: [{ message: { content: JSON.stringify({ evidenceId: id }) } }] })
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(new Response(null, { status: 429 }))
    .mockResolvedValueOnce(response('delivery'))
    .mockResolvedValueOnce(response('invented'))
    .mockImplementation(async () => new Response(null, { status: 429 }))
  vi.stubGlobal('fetch', fetch)
  expect((await selectPublicEvidence('test')).provider).toContain('groq')
  expect(fetch.mock.calls[0]![0]).toContain('googleapis')
  expect(fetch.mock.calls[1]![0]).toContain('groq.com')
  expect((await selectPublicEvidence('test')).failure).toBe(true)
  expect((await selectPublicEvidence('test')).quota).toBe(true)
  expect(fetch).toHaveBeenCalledTimes(4)
  expect((await selectPublicEvidence('test')).quota).toBe(true)
  expect(fetch).toHaveBeenCalledTimes(4)
  expect(fetch.mock.calls.some(([url]) => String(url).includes('api.openai.com'))).toBe(false)
})

it('records reported tokens and immutable estimates only for a known rate card', () => {
  const fact: PilotAttempt = {
    provider: 'openai',
    model: 'gpt-4.1-mini',
    status: 'Completed',
    fallback: false,
    input: null,
    output: null,
    total: null,
    usd: null,
    rateCard: null,
  }
  meterAttempt(fact, { usage: { prompt_tokens: 100, completion_tokens: 20, total_tokens: 120 } })
  expect(fact).toMatchObject({ input: 100, output: 20, total: 120, rateCard: '2026-09-01' })
  expect(fact.usd).toBeCloseTo(0.000072, 9)
  const partial = { ...fact, model: 'unknown', usd: null, rateCard: null }
  meterAttempt(partial, { usage: { prompt_tokens: 100 } })
  expect(partial).toMatchObject({ input: 100, output: null, total: null, usd: null })
})
