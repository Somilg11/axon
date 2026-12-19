import { readFile, writeFile } from 'node:fs/promises'
import { LocalKnowledgeModels } from '@axon/knowledge'
import { KNOWLEDGE_MIN_RELEVANCE } from '@axon/services'
import { createHarness, idempotencyKey } from '../test/integration/harness.js'
import type { v1 } from '@axon/contracts'

const root = new URL('../../../evals/', import.meta.url)
const cases = JSON.parse(await readFile(new URL('knowledge-cases.json', root), 'utf8')) as {
  documents: Array<Omit<v1.knowledge.IngestDocument, 'metadata'>>
  queries: Array<{ id: string; query: string; asOf: string; expected: string | null }>
}
const models = new LocalKnowledgeModels()
if (!models.ready())
  throw new Error('Provision local knowledge models before running the live retrieval evaluation.')
const harness = await createHarness(undefined, undefined, models)
const results: Array<{
  id: string
  passed: boolean
  topSource: string | null
  score: number | null
  grounded: boolean
}> = []
try {
  for (const document of cases.documents) {
    const response = await harness.app.inject({
      method: 'POST',
      url: '/v1/knowledge',
      headers: { ...harness.headers, 'idempotency-key': idempotencyKey() },
      payload: {
        ...document,
        metadata: { docType: 'policy', jurisdiction: 'IN', productLine: 'store' },
      },
    })
    if (response.statusCode !== 201) throw new Error(`Ingestion failed: ${response.body}`)
    const published = await harness.app.inject({
      method: 'POST',
      url: `/v1/knowledge/${response.json().id}/transitions`,
      headers: { ...harness.headers, 'idempotency-key': idempotencyKey() },
      payload: { action: 'publish' },
    })
    if (published.statusCode !== 200) throw new Error(`Publication failed: ${published.body}`)
  }
  for (const item of cases.queries) {
    const response = await harness.app.inject({
      method: 'POST',
      url: '/v1/knowledge/search',
      headers: harness.headers,
      payload: {
        query: item.query,
        asOf: item.asOf,
        jurisdiction: 'IN',
        productLine: 'store',
        limit: 5,
      },
    })
    if (response.statusCode !== 200) throw new Error(`Retrieval failed: ${response.body}`)
    const result = response.json<v1.knowledge.KnowledgeSearchResult>()
    const top = result.hits[0]
    results.push({
      id: item.id,
      passed: item.expected === null ? !result.grounded && !top : top?.sourceRef === item.expected,
      topSource: top?.sourceRef ?? null,
      score: top?.score ?? null,
      grounded: result.grounded,
    })
  }
  const report = {
    status: 'evaluated',
    embeddingModel: models.embeddingModel,
    rerankerModel: models.rerankerModel,
    threshold: KNOWLEDGE_MIN_RELEVANCE,
    datasetSize: cases.queries.length,
    passed: results.every((item) => item.passed),
    limitation:
      'Small synthetic retrieval regression corpus. This does not establish production answer quality or confidence calibration.',
    results,
  }
  await writeFile(new URL('knowledge-report.json', root), JSON.stringify(report, null, 2) + '\n')
  console.log(JSON.stringify(report))
  if (!report.passed) process.exitCode = 1
} finally {
  await harness.close()
}
