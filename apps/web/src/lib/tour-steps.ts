import { botPath } from './bot-routes'

export interface TourStep {
  title: string
  text: string
  tip?: string
  path: '/dashboard' | '/knowledge' | '/bots' | ReturnType<typeof botPath>
  /** No target centres the card over the whole dimmed page. */
  target?: string
}

const at = (name: string) => `[data-tour="${name}"]`

/** Steps never submit anything. Without a bot they stay on the catalog instead of inventing one. */
export function tourSteps(bot?: { id: string; name: string }): TourStep[] {
  return [
    {
      title: 'A quick look around',
      text: 'Your bot answers customers from the policy you publish, and hands off to your team when it can’t. This takes about a minute.',
      tip: 'Arrow keys also move between steps. Escape closes the guide.',
      path: '/dashboard',
    },
    {
      title: 'Your setup checklist',
      text: 'Four steps to a live bot. Each one ticks itself off when it has really happened in this workspace.',
      path: '/dashboard',
      target: at('setup-guide'),
    },
    {
      title: 'Where questions stop',
      text: 'This splits every question in two: quoted from your policy, or handed to your team. The second group shows you what to write next.',
      path: '/dashboard',
      target: at('cascade'),
    },
    {
      title: 'Publish what bots may quote',
      text: 'Paste your FAQ with one topic per heading. Save a draft, read it back, then publish. Bots only quote published versions.',
      tip: 'Customers will see this wording, so write it for them.',
      path: '/knowledge',
      target: at('add-policy'),
    },
    {
      title: bot ? 'Your bots' : 'Create your first bot',
      text: bot
        ? 'Each row is one bot with its own policy, key and usage. Open it to configure how it replies.'
        : 'Once a policy is published, New bot lets you name it, pick a tone and pin the policy it may quote.',
      path: '/bots',
      target: at(bot ? 'bot-card' : 'bot-empty'),
    },
    {
      title: 'Test before customers do',
      text: bot
        ? 'Ask something your policy covers, then something it doesn’t. You should see a cited answer, then a handoff.'
        : 'Every bot has a Playground where you can test an answer and a handoff before going live.',
      tip: 'Playground messages are marked as test traffic.',
      path: bot ? botPath(bot.id, 'playground') : '/bots',
      target: at(bot ? 'chat-composer' : 'bots-catalog'),
    },
    {
      title: 'Connect your app',
      text: bot
        ? 'Create a key and keep it on your backend. Your server sends the question to /v1/chat and shows the answer or routes the handoff.'
        : 'Each bot has an Integration page with its key and a copy-paste request for your backend.',
      tip: 'A key is shown once. Never put it in a browser or mobile app.',
      path: bot ? botPath(bot.id, 'integration') : '/bots',
      target: at(bot ? 'integration-key' : 'bots-catalog'),
    },
    {
      title: 'That’s everything',
      text: 'Open this guide again any time from the top bar.',
      path: '/dashboard',
      target: at('guide'),
    },
  ]
}
