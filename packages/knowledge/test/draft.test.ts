import { describe, expect, it } from 'vitest'
import { extractiveDraft } from '../src/draft.js'

describe('extractive knowledge drafts', () => {
  it('retains a line-wrapped qualifier in the cited sentence', () => {
    const text = 'A failed delivery is likely\nonly after capture.'
    expect(extractiveDraft([{ id: 'wrapped', content: '# Example\n\n' + text }]).claims).toEqual([
      { text, chunkId: 'wrapped' },
    ])
  })
  it('keeps complete sentences, negations, and source citations', () => {
    const draft = extractiveDraft([
      { id: 'policy', content: '# Rules\nDo not refund digital goods. Contact support instead.' },
    ])
    expect(draft).toEqual({
      kind: 'extractive',
      grounded: true,
      failures: [],
      claims: [{ text: 'Do not refund digital goods.', chunkId: 'policy' }],
    })
  })
  it('withholds empty evidence and never truncates a long sentence into an unsupported claim', () => {
    expect(extractiveDraft([]).grounded).toBe(false)
    expect(
      extractiveDraft([{ id: 'long', content: 'Allowed '.repeat(200) + 'only after review.' }])
        .claims,
    ).toEqual([])
  })
  it('bounds output to five cited sentences and retains Unicode', () => {
    const chunks = Array.from({ length: 10 }, (_, index) => ({
      id: String(index),
      content: 'रिफंड केवल समीक्षा के बाद।',
    }))
    const draft = extractiveDraft(chunks)
    expect(draft.claims).toHaveLength(5)
    expect(draft.grounded).toBe(true)
  })
})
