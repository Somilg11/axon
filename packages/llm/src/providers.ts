/**
 * Provider registry.
 *
 * Providers are resolved lazily and cached: a process that never calls Google
 * must not require GOOGLE_GENERATIVE_AI_API_KEY to boot. A route that names an
 * unconfigured provider is skipped with a logged reason rather than throwing —
 * a partially configured environment should degrade, not die.
 */
import { createAnthropic } from '@ai-sdk/anthropic'
import { createGoogleGenerativeAI } from '@ai-sdk/google'
import { createOpenAI } from '@ai-sdk/openai'
import type { LanguageModelV1 } from 'ai'
import { ConfigurationError } from '@axon/core'
import type { ProviderName } from './types.js'

export interface ProviderCredentials {
  anthropicApiKey?: string
  openaiApiKey?: string
  googleApiKey?: string
}

type ModelFactory = (model: string) => LanguageModelV1

export class ProviderRegistry {
  private readonly factories = new Map<ProviderName, ModelFactory>()
  private readonly modelCache = new Map<string, LanguageModelV1>()

  constructor(credentials: ProviderCredentials = readCredentialsFromEnv()) {
    if (credentials.anthropicApiKey) {
      const client = createAnthropic({ apiKey: credentials.anthropicApiKey })
      this.factories.set('anthropic', (model) => client(model))
    }
    if (credentials.openaiApiKey) {
      const client = createOpenAI({ apiKey: credentials.openaiApiKey, compatibility: 'strict' })
      this.factories.set('openai', (model) => client(model))
    }
    if (credentials.googleApiKey) {
      const client = createGoogleGenerativeAI({ apiKey: credentials.googleApiKey })
      this.factories.set('google', (model) => client(model))
    }
  }

  isConfigured(provider: ProviderName): boolean {
    return this.factories.has(provider)
  }

  configuredProviders(): ProviderName[] {
    return [...this.factories.keys()]
  }

  model(provider: ProviderName, model: string): LanguageModelV1 {
    const cacheKey = `${provider}:${model}`
    const cached = this.modelCache.get(cacheKey)
    if (cached) return cached

    const factory = this.factories.get(provider)
    if (!factory) {
      throw new ConfigurationError(`LLM provider "${provider}" is not configured.`, {
        provider,
        configured: this.configuredProviders(),
      })
    }
    const instance = factory(model)
    this.modelCache.set(cacheKey, instance)
    return instance
  }
}

export function readCredentialsFromEnv(env: NodeJS.ProcessEnv = process.env): ProviderCredentials {
  return {
    anthropicApiKey: env.ANTHROPIC_API_KEY || undefined,
    openaiApiKey: env.OPENAI_API_KEY || undefined,
    googleApiKey: env.GOOGLE_GENERATIVE_AI_API_KEY || undefined,
  }
}
