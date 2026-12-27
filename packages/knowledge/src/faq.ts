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
  'would',
  'should',
  'will',
  'want',
  'need',
  'know',
  'tell',
  'there',
])

/**
 * Compare on the uninflected form, so "returns" finds "return" and "deliveries"
 * finds "delivery". Only regular endings: a missed match is a handoff, while a
 * loose one is a wrong answer.
 */
function stem(word: string) {
  const root = word.replace(/(?:ies|ing|ed|es|s|y)$/u, '')
  return root.length >= 4 ? root : word
}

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
      ?.filter((w) => !stop.has(w))
      .map(stem) ?? []
  if (!words.length) return null
  const sections = source
    .split(/(?=^#{1,6}\s)/mu)
    .map((s) => {
      const heading = /^#{1,6} (.+)/u.exec(s)?.[1] ?? ''
      const text = s.replace(/^#{1,6} .+\n?/u, '').trim()
      // The heading names the topic, so it counts as evidence. It is never quoted.
      return { text, searchable: `${heading}\n${text}`.toLowerCase() }
    })
    .filter((s) => s.text)
  const matches = sections.filter(
    (s) => Buffer.byteLength(s.text) <= 800 && words.every((w) => s.searchable.includes(w)),
  )
  if (matches.length !== 1) return null
  const { text } = matches[0]!
  const hit = hits.find((h) => h.content.includes(text))
  if (!hit) return null
  const claims = text
    .split(/(?<=[.!?])\s+|\n{2,}/u)
    .map((sentence) => ({ text: sentence.trim(), chunkId: hit.id }))
  return checkGrounding(claims, [hit]).grounded ? { text, chunkId: hit.id } : null
}
