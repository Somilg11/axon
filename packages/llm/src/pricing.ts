/**
 * Token pricing → AXON credits.
 *
 * Prices are per 1M tokens in USD and live in a VERSIONED table. A usage row is
 * priced once, at write time, against a named version, and the priced value is
 * stored — never recomputed at invoice time (docs/axon.md §12.5). Editing a
 * price in place silently rewrites history, so add a version instead.
 */
import type { ProviderName } from './types.js'

export const RATE_CARD_VERSION = '2026-09-01'

/** 1 credit = 1 US cent of underlying provider cost, before margin. */
const CREDITS_PER_USD = 100

interface ModelPrice {
  inputPerMillionUsd: number
  outputPerMillionUsd: number
}

const PRICES: Record<string, ModelPrice> = {
  // Anthropic
  'claude-opus-5': { inputPerMillionUsd: 15, outputPerMillionUsd: 75 },
  'claude-sonnet-5': { inputPerMillionUsd: 3, outputPerMillionUsd: 15 },
  'claude-haiku-4-5-20251001': { inputPerMillionUsd: 1, outputPerMillionUsd: 5 },
  // OpenAI
  'gpt-4.1': { inputPerMillionUsd: 2, outputPerMillionUsd: 8 },
  'gpt-4.1-mini': { inputPerMillionUsd: 0.4, outputPerMillionUsd: 1.6 },
  // Google
  'gemini-2.0-flash': { inputPerMillionUsd: 0.1, outputPerMillionUsd: 0.4 },
  'gemini-1.5-pro': { inputPerMillionUsd: 1.25, outputPerMillionUsd: 5 },
}

/** Unknown models are priced pessimistically — never silently free. */
const FALLBACK_PRICE: ModelPrice = { inputPerMillionUsd: 15, outputPerMillionUsd: 75 }

export function priceCall(
  model: string,
  inputTokens: number,
  outputTokens: number,
): { usd: number; credits: number; rateCardVersion: string; priceKnown: boolean } {
  const price = PRICES[model]
  const effective = price ?? FALLBACK_PRICE
  const usd =
    (inputTokens / 1_000_000) * effective.inputPerMillionUsd +
    (outputTokens / 1_000_000) * effective.outputPerMillionUsd
  return {
    usd,
    credits: usd * CREDITS_PER_USD,
    rateCardVersion: RATE_CARD_VERSION,
    priceKnown: price !== undefined,
  }
}

export function isPriced(model: string): boolean {
  return model in PRICES
}

export function knownModels(): Array<{ model: string; provider: ProviderName | 'unknown' }> {
  return Object.keys(PRICES).map((model) => ({
    model,
    provider: model.startsWith('claude')
      ? 'anthropic'
      : model.startsWith('gpt')
        ? 'openai'
        : model.startsWith('gemini')
          ? 'google'
          : 'unknown',
  }))
}
