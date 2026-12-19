import { ConfigurationError } from '@axon/core'

export interface KnowledgeModels {
  readonly embeddingModel: string
  readonly rerankerModel?: string
  ready?(): boolean
  embed(texts: string[]): Promise<number[][]>
  /** Bounded relevance scores in [0,1]. A rank alone cannot establish answerability. */
  rerank(query: string, passages: string[]): Promise<number[]>
}

/** RRF combines ranks without comparing incompatible cosine and full-text scores (§6). */
export function reciprocalRankFusion(lists: string[][], limit = 20): string[] {
  const scores = new Map<string, number>()
  for (const list of lists) {
    for (const [index, id] of [...new Set(list)].entries()) {
      scores.set(id, (scores.get(id) ?? 0) + 1 / (60 + index + 1))
    }
  }
  return [...scores]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([id]) => id)
}

/** Reject malformed model output before it enters a vector literal or produces an answerability decision. */
export function validateVectors(vectors: number[][], expected: number): number[][] {
  if (
    vectors.length !== expected ||
    vectors.some(
      (v) => v.length !== 384 || v.some((x) => !Number.isFinite(x)) || !v.some((x) => x !== 0),
    )
  ) {
    throw new ConfigurationError(
      'Embedding model must return finite, nonzero 384-dimensional vectors.',
    )
  }
  return vectors
}

/** Checks verbatim sentence provenance, not semantic entailment. Partial quotes cannot drop a source negation. */
export function checkGrounding(
  claims: Array<{ text: string; chunkId: string }>,
  chunks: Array<{ id: string; content: string }>,
): { grounded: boolean; failures: number[] } {
  const normalize = (text: string) => text.replace(/\s+/g, ' ').trim()
  const failures = claims.flatMap((claim, index) => {
    const source = chunks.find((chunk) => chunk.id === claim.chunkId)
    const sentences =
      source?.content.split(/(?<=[.!?])\s+|\n{2,}|(?<=^#{1,6} .+)\n/mu).map(normalize) ?? []
    return source && normalize(claim.text) && sentences.includes(normalize(claim.text))
      ? []
      : [index]
  })
  return { grounded: claims.length > 0 && failures.length === 0, failures }
}
