export const BOT_TONES = ['lilac', 'peach', 'mint', 'sky', 'rose'] as const
export type BotTone = (typeof BOT_TONES)[number]

/** The same bot keeps the same colour on every screen without storing one. */
export function botTone(id: string): BotTone {
  let hash = 0
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0
  return BOT_TONES[hash % BOT_TONES.length]!
}
