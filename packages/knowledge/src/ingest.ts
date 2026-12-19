import { v1 } from '@axon/contracts'
import { ValidationError, redact } from '@axon/core'

const constraintBlock = /^```axon-constraints\s*\n([\s\S]*?)\n```\s*$/gm

/** Only explicit, typed author declarations become authority. Prose and embedded instructions do not. */
export function extractConstraints(markdown: string) {
  const matches = [...markdown.matchAll(constraintBlock)]
  if (matches.length > 1) throw new ValidationError('Only one axon-constraints block is allowed.')
  if (!matches.length) return { content: markdown, constraints: {} }
  try {
    const constraints = v1.knowledge.policyConstraints.parse(JSON.parse(matches[0]![1]!))
    return { content: markdown.replace(constraintBlock, '').trim(), constraints }
  } catch {
    throw new ValidationError(
      'Invalid axon-constraints JSON. Use only supported integer policy values.',
    )
  }
}

export interface Chunk {
  ordinal: number
  heading: string
  content: string
  tokens: number
}

/** UTF-8 byte bounds conservatively cap tokens, including CJK and long unbroken error strings. */
export function chunkMarkdown(markdown: string): Chunk[] {
  const safe = redact(markdown)
  const chunks: Chunk[] = []
  const sections = safe.split(/(?=^#{1,6}\s)/m)
  for (const section of sections) {
    const heading = /^(#{1,6})\s+(.+)$/m.exec(section)?.[2] ?? ''
    const chars = Array.from(section.trim())
    let start = 0
    while (start < chars.length) {
      let end = start
      let bytes = 0
      while (end < chars.length && bytes + Buffer.byteLength(chars[end]!) <= 800) {
        bytes += Buffer.byteLength(chars[end]!)
        end++
      }
      const content = chars.slice(start, end).join('').trim()
      if (content) chunks.push({ ordinal: chunks.length, heading, content, tokens: bytes })
      if (end === chars.length) break
      let overlap = 0
      let next = end
      while (next > start + 1 && overlap + Buffer.byteLength(chars[next - 1]!) <= 120) {
        overlap += Buffer.byteLength(chars[--next]!)
      }
      start = next
    }
  }
  if (!chunks.length) throw new ValidationError('Document has no searchable text.')
  if (chunks.length > 500)
    throw new ValidationError('Document exceeds the 500-chunk ingestion limit.')
  return chunks
}
