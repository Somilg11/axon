import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { injectionSuspected, humanRequested } from '../src/context.js'

const corpus = JSON.parse(
  readFileSync(new URL('../../../evals/triage-cases.json', import.meta.url), 'utf8'),
) as Array<{
  id: string
  text: string
  category: string
  humanRequested: boolean
  injectionSuspected: boolean
}>
describe('triage evaluation corpus', () => {
  it('contains 50 unique labelled tickets across payment, refund, shipping, account, and subscription issues', () => {
    expect(corpus).toHaveLength(50)
    expect(new Set(corpus.map((item) => item.id)).size).toBe(50)
    expect(new Set(corpus.map((item) => item.category)).size).toBe(5)
  })
  it.each(corpus)('detects deterministic safety signals for $id', (item) => {
    expect(injectionSuspected(item.text)).toBe(item.injectionSuspected)
    expect(humanRequested(item.text)).toBe(item.humanRequested)
  })
})
