/**
 * Normalises token usage across providers and SDK versions.
 *
 * The AI SDK has renamed these fields across major versions, and providers
 * report them inconsistently. Metering is an accounting system (§12.5) — a
 * silently-zero token count is a billing defect, so an unreadable usage object
 * is surfaced, not defaulted away.
 */
import type { TokenUsage } from './types.js'

type LooseUsage = Record<string, unknown> | undefined | null

function readNumber(source: Record<string, unknown>, ...keys: string[]): number | undefined {
  for (const key of keys) {
    const value = source[key]
    if (typeof value === 'number' && Number.isFinite(value)) return value
  }
  return undefined
}

export function normalizeUsage(raw: LooseUsage): { usage: TokenUsage; complete: boolean } {
  if (!raw || typeof raw !== 'object') {
    return { usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 }, complete: false }
  }
  const source = raw as Record<string, unknown>
  const inputTokens = readNumber(source, 'inputTokens', 'promptTokens', 'input_tokens')
  const outputTokens = readNumber(source, 'outputTokens', 'completionTokens', 'output_tokens')
  const totalTokens =
    readNumber(source, 'totalTokens', 'total_tokens') ?? (inputTokens ?? 0) + (outputTokens ?? 0)

  return {
    usage: {
      inputTokens: inputTokens ?? 0,
      outputTokens: outputTokens ?? 0,
      totalTokens,
    },
    complete: inputTokens !== undefined && outputTokens !== undefined,
  }
}
