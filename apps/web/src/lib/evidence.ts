/** Splits a passage so the words an answer reused can be marked in place. */
export function markEvidence(passage: string, answer: string) {
  const words = new Set(answer.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? [])
  return (passage.match(/[\p{L}\p{N}]+|[^\p{L}\p{N}]+/gu) ?? []).map((text) => ({
    text,
    used: words.has(text.toLowerCase()),
  }))
}
