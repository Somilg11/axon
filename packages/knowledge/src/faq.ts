import { checkGrounding } from './retrieval.js'
const stop = new Set([
  'what',
  'when',
  'does',
  'your',
  'this',
  'have',
  'with',
  'long',
  'take',
  'please',
  'policy',
  'about',
  'could',
])

/** Return a single complete source section. Ambiguous matches and partial chunks require human review. */
export function faqExcerpt(
  question: string,
  source: string,
  hits: Array<{ id: string; content: string }>,
) {
  const words =
    question
      .toLowerCase()
      .match(/[a-z]{4,}/g)
      ?.filter((w) => !stop.has(w)) ?? []
  if (!words.length) return null
  const sections = source
    .split(/(?=^#{1,6}\s)/mu)
    .map((s) => s.replace(/^#{1,6} .+\n?/u, '').trim())
    .filter(Boolean)
  const matches = sections.filter(
    (s) => Buffer.byteLength(s) <= 800 && words.every((w) => s.toLowerCase().includes(w)),
  )
  if (matches.length !== 1) return null
  const text = matches[0]!
  const hit = hits.find((h) => h.content.includes(text))
  if (!hit) return null
  const claims = text
    .split(/(?<=[.!?])\s+|\n{2,}/u)
    .map((sentence) => ({ text: sentence.trim(), chunkId: hit.id }))
  return checkGrounding(claims, [hit]).grounded ? { text, chunkId: hit.id } : null
}
