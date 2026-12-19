import type { v1 } from '@axon/contracts'
/** Keep selected-bot usage separate from the workspace rollup. Unknown measurements remain unknown. */
export function usageForBot(data: v1.bots.Usage, id: string): v1.bots.Usage {
  const groups = data.groups.filter((row) => row.botId === id)
  const count = (
    key: 'messages' | 'answered' | 'handoffs' | 'failures' | 'limited' | 'quota' | 'fallbacks',
  ) => groups.reduce((n, row) => n + row[key], 0)
  const measured = (key: 'attempts' | 'input' | 'output' | 'total' | 'usd') =>
    groups.some((row) => row[key] === null)
      ? null
      : groups.reduce((n, row) => n + (row[key] ?? 0), 0)
  return {
    groups,
    all: {
      messages: count('messages'),
      answered: count('answered'),
      handoffs: count('handoffs'),
      failures: count('failures'),
      limited: count('limited'),
      quota: count('quota'),
      fallbacks: count('fallbacks'),
      attempts: measured('attempts'),
      input: measured('input'),
      output: measured('output'),
      total: measured('total'),
      usd: measured('usd'),
    },
  }
}
