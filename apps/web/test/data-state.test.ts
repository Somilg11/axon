import { expect, it } from 'vitest'
import { beginLoad } from '../src/lib/data-state'
it('keeps same-view data during refresh but never displays another workspace, bot or time filter', () => {
  const previous = {
    key: 'workspace-a:/bots/bot-a/analytics?days=7',
    data: { messages: 42 },
    error: 'Previous failure',
    pending: false,
  }
  expect(beginLoad(previous, previous.key)).toMatchObject({
    data: { messages: 42 },
    pending: true,
    error: undefined,
  })
  for (const key of [
    'workspace-b:/bots/bot-a/analytics?days=7',
    'workspace-a:/bots/bot-b/analytics?days=7',
    'workspace-a:/bots/bot-a/analytics?days=1',
  ]) {
    expect(beginLoad(previous, key)).toEqual({ key, pending: true })
  }
})
