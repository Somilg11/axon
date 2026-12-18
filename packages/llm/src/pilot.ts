import { normalizeUsage } from './usage.js'
import { priceCall } from './pricing.js'
import { z } from 'zod'
const routes = {
  gemini: [
    'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
    'gemini-3.5-flash-lite',
  ],
  groq: ['https://api.groq.com/openai/v1/chat/completions', 'openai/gpt-oss-20b'],
  openai: ['https://api.openai.com/v1/chat/completions', 'gpt-4.1-mini'],
} as const
const choice = z.object({ evidenceId: z.enum(['delivery', 'handoff']) }).strict()
const schema = {
  type: 'object',
  properties: { evidenceId: { type: 'string', enum: ['delivery', 'handoff'] } },
  additionalProperties: false,
  required: ['evidenceId'],
}
export type PilotAttempt = {
  provider: string
  model: string
  fallback: boolean
  status: string
  input: number | null
  output: number | null
  total: number | null
  usd: number | null
  rateCard: string | null
}
/** Snapshot reported usage and known prices once. Missing counts never become zeros. */
export function meterAttempt(attempt: PilotAttempt, raw: unknown) {
  const body = z
    .object({ model: z.string().max(160).optional(), usage: z.record(z.unknown()).nullish() })
    .safeParse(raw)
  if (!body.success) return
  if (body.data.model) attempt.model = body.data.model
  const u = body.data.usage
  const count = z.number().int().nonnegative().safe()
  const input = count.safeParse(u?.prompt_tokens)
  const output = count.safeParse(u?.completion_tokens)
  const total = count.safeParse(u?.total_tokens)
  const normalized = normalizeUsage({
    inputTokens: input.data,
    outputTokens: output.data,
    totalTokens: total.data,
  })
  attempt.input = input.data ?? null
  attempt.output = output.data ?? null
  attempt.total = total.data ?? (normalized.complete ? normalized.usage.totalTokens : null)
  if (!normalized.complete) return
  const model =
    attempt.provider === 'openai' && attempt.model === 'gpt-4.1-mini-2025-04-14'
      ? 'gpt-4.1-mini'
      : attempt.model
  const price = priceCall(model, normalized.usage.inputTokens, normalized.usage.outputTokens)
  if (
    price.priceKnown &&
    ((attempt.provider === 'openai' && model.startsWith('gpt-')) ||
      (attempt.provider === 'gemini' && model.startsWith('gemini-')))
  ) {
    attempt.usd = price.usd
    attempt.rateCard = price.rateCardVersion
  }
}
const cooldown = new Map<string, number>()
let windowStart = 0,
  remaining = 0
/** Fixed process budget including retries. The caller supplies only the versioned public example. */
export async function selectPublicEvidence(prompt: string, attempts: PilotAttempt[] = []) {
  const mode = process.env.AXON_BOT_MODE
  const plan =
    mode === 'public'
      ? (['gemini', 'groq'] as const)
      : mode === 'openai'
        ? (['openai'] as const)
        : []
  if (!plan.length)
    return { provider: 'Local extractive', quota: false, failure: false, allow: true }
  let quota = false
  if (Date.now() - windowStart >= 60000) {
    windowStart = Date.now()
    remaining = 6
  }
  for (const name of plan) {
    const key =
      process.env['AXON_BOT_' + name.toUpperCase() + '_KEY'] ??
      (name === 'gemini'
        ? process.env.GEMINI_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY
        : name === 'groq'
          ? process.env.GROQ_API_KEY
          : undefined)
    const [url, defaultModel] = routes[name]
    const model = process.env['AXON_BOT_' + name.toUpperCase() + '_MODEL'] || defaultModel
    if (!key || Buffer.byteLength(prompt) > 800 || !/^[A-Za-z0-9./_-]{1,70}$/.test(model)) break
    if ((cooldown.get(name) ?? 0) > Date.now()) {
      quota = true
      continue
    }
    if (remaining <= 0) {
      quota = true
      break
    }
    remaining--
    const attempt: PilotAttempt = {
      provider: name,
      model,
      fallback: name === 'groq',
      status: 'Unavailable',
      input: null,
      output: null,
      total: null,
      usd: null,
      rateCard: null,
    }
    attempts.push(attempt)
    try {
      const res = await fetch(url, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(4000),
        headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json' },
        body: JSON.stringify({
          model,
          messages: [{ role: 'user', content: prompt }],
          ...(name === 'gemini' ? { max_tokens: 256 } : { max_completion_tokens: 256 }),
          response_format: {
            type: 'json_schema',
            json_schema: { name: 'support', strict: true, schema },
          },
        }),
      })
      attempt.status =
        res.status === 429 ? 'Rate limited' : res.ok ? 'Invalid output' : 'HTTP ' + res.status
      if (res.status === 429) {
        const delay = Number(res.headers.get('retry-after'))
        cooldown.set(name, Date.now() + (Number.isFinite(delay) && delay > 0 ? delay : 60) * 1000)
        quota = true
        continue
      }
      if (res.status >= 500 || res.status === 408) continue
      if (!res.ok) break
      const raw: unknown = await res.json()
      meterAttempt(attempt, raw)
      const data = z
        .object({
          choices: z
            .array(z.object({ message: z.object({ content: z.string().max(512) }) }))
            .length(1),
        })
        .parse(raw)
      const selected = choice.parse(JSON.parse(data.choices[0]!.message.content))
      attempt.status = 'Completed'
      return {
        provider: name + ' · ' + attempt.model.slice(0, 80) + ' · delivery/1',
        allow: selected.evidenceId === 'delivery',
        quota,
        failure: false,
      }
    } catch (error) {
      if (error instanceof SyntaxError || error instanceof z.ZodError) break
    }
  }
  return {
    provider: quota ? 'Local · provider quota reached' : 'Local · provider unavailable',
    allow: true,
    quota,
    failure: attempts.some((a) => a.status !== 'Rate limited') || !quota,
  }
}
