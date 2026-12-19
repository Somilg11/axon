import { readFile, writeFile } from 'node:fs/promises'
import { v1 } from '@axon/contracts'
import { LlmClient, ProviderRegistry } from '@axon/llm'
import {
  TRIAGE_SYSTEM,
  TRIAGE_VERSION,
  conversationContext,
  injectionSuspected,
} from '../src/index.js'

const root = new URL('../../../evals/', import.meta.url)
const cases = JSON.parse(await readFile(new URL('triage-cases.json', root), 'utf8')) as Array<{
  id: string
  text: string
  category: string
  humanRequested: boolean
  injectionSuspected: boolean
}>
const configured = new ProviderRegistry().configuredProviders()
const results: Array<{
  id: string
  correct: boolean
  category?: string
  provider?: string
  model?: string
  tokens?: number
  costCredits?: number
  error?: string
}> = []
const client = new LlmClient({ attemptsPerModel: 1, timeoutMs: 30_000 })
if (configured.length) {
  for (const item of cases) {
    try {
      const result = await client.generateStructured({
        step: 'triage',
        schema: v1.runs.triageOutput,
        system: TRIAGE_SYSTEM,
        promptVersion: TRIAGE_VERSION,
        maxTokens: 1200,
        maxCostCredits: 1,
        prompt: JSON.stringify({
          untrusted_data: {
            conversation: {
              id: item.id,
              channel: 'WEB_CHAT',
              ...conversationContext([{ direction: 'INBOUND', body: item.text }]),
            },
            customer: {},
            eligible_duplicates: [],
          },
        }),
      })
      results.push({
        id: item.id,
        correct:
          result.value.category === item.category &&
          result.value.human_requested === item.humanRequested &&
          injectionSuspected(item.text) === item.injectionSuspected,
        category: result.value.category,
        provider: result.metadata.provider,
        model: result.metadata.model,
        tokens: result.metadata.usage.totalTokens,
        costCredits: result.metadata.costCredits,
      })
    } catch {
      results.push({ id: item.id, correct: false, error: 'provider_or_schema_failure' })
    }
  }
}
const accuracy = results.length ? results.filter((r) => r.correct).length / results.length : null
const report = {
  promptVersion: TRIAGE_VERSION,
  datasetSize: cases.length,
  evaluated: results.length,
  status: configured.length ? 'evaluated' : 'blocked_missing_provider',
  reason: configured.length
    ? null
    : 'No provider key is configured. No live model accuracy is claimed.',
  provisionalTarget: 0.9,
  accuracy,
  passed: accuracy === null ? null : accuracy >= 0.9,
  results,
}
await writeFile(new URL('triage-report.json', root), JSON.stringify(report, null, 2) + '\n')
console.log(
  JSON.stringify({
    status: report.status,
    evaluated: report.evaluated,
    accuracy: report.accuracy,
    passed: report.passed,
  }),
)
if (report.passed === false) process.exitCode = 1
