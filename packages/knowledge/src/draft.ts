import { checkGrounding } from './retrieval.js'

/** Extract complete source sentences; never paraphrase or truncate away a qualifier or negation. */
export function extractiveDraft(chunks: Array<{ id: string; content: string }>) {
  const claims = chunks.slice(0, 5).flatMap((chunk) => {
    const text = chunk.content
      .split(/(?<=[.!?])\s+|\n{2,}|(?<=^#{1,6} .+)\n/mu)
      .map((sentence) => sentence.trim())
      .find(
        (sentence) =>
          sentence.length > 0 && Buffer.byteLength(sentence) <= 800 && !/^[#`]/u.test(sentence),
      )
    return text ? [{ text, chunkId: chunk.id }] : []
  })
  return { kind: 'extractive' as const, claims, ...checkGrounding(claims, chunks) }
}
