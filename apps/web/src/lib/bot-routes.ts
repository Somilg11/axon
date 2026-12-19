export const botSections = ['integration', 'usage', 'playground'] as const
export type BotSection = (typeof botSections)[number]
/** Bot identity is carried by the URL. Unknown sections never select another bot. */
export function botPath(id: string, section: BotSection = 'integration') {
  return `/bots/${encodeURIComponent(id)}/${section}` as const
}
export function parseBotPath(path: string) {
  const match = /^\/bots\/([^/]+)(?:\/(integration|usage|playground))?\/?$/.exec(path)
  if (!match) return null
  try {
    return { id: decodeURIComponent(match[1]!), section: (match[2] ?? 'integration') as BotSection }
  } catch {
    return null
  }
}
export function legacyBotSection(value: string | undefined): BotSection {
  return value === 'Usage' ? 'usage' : value === 'Playground' ? 'playground' : 'integration'
}
