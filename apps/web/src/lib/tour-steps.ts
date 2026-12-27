import type { BotMood } from '@/components/ui/star-bot'
import { botPath } from './bot-routes'

export interface TourStep {
  title: string
  text: string
  tip?: string
  path: '/dashboard' | '/knowledge' | '/bots' | ReturnType<typeof botPath>
  /** No target centres the card over the whole dimmed page. */
  target?: string
  mood: BotMood
}

const at = (name: string) => `[data-tour="${name}"]`

/** Steps never submit anything. Without a bot they stay on the catalog instead of inventing one. */
export function tourSteps(bot?: { id: string; name: string }): TourStep[] {
  return [
    {
      title: 'Hi, I’m Axon!',
      text: 'I answer your customers from the policy you publish, and call your team when I can’t. Let me show you around. It takes about a minute.',
      tip: 'Use the arrow keys to move, Escape to leave.',
      path: '/dashboard',
      mood: 'happy',
    },
    {
      title: 'Your setup checklist',
      text: 'Four steps to a live bot. Each one ticks itself off when it has really happened in this workspace.',
      path: '/dashboard',
      target: at('setup-guide'),
      mood: 'happy',
    },
    {
      title: 'Where questions stop',
      text: 'Every square is a question. Green ones were quoted from your policy. Peach ones went to a person, and show you what to write next.',
      path: '/dashboard',
      target: at('cascade'),
      mood: 'wow',
    },
    {
      title: 'Publish what I may say',
      text: 'Paste your FAQ with one topic per heading. Save a draft, read it back, then publish. I only quote published versions.',
      tip: 'Customers will see this wording, so write it for them.',
      path: '/knowledge',
      target: at('add-policy'),
      mood: 'thinking',
    },
    {
      title: bot ? 'Meet your bots' : 'Create your first bot',
      text: bot
        ? 'Each card is one bot with its own policy, key and usage. Open it to configure how it replies.'
        : 'Once a policy is published, New bot lets you name it, pick a tone and pin the policy it may quote.',
      path: '/bots',
      target: at(bot ? 'bot-card' : 'bot-empty'),
      mood: 'happy',
    },
    {
      title: 'Try me before customers do',
      text: bot
        ? 'Ask something your policy covers, then something it doesn’t. You should see a cited answer, then a handoff.'
        : 'Every bot has a Playground where you can test an answer and a handoff before going live.',
      tip: 'Playground messages are marked as test traffic.',
      path: bot ? botPath(bot.id, 'playground') : '/bots',
      target: at(bot ? 'chat-composer' : 'bots-catalog'),
      mood: 'wow',
    },
    {
      title: 'Connect your app',
      text: bot
        ? 'Create a key and keep it on your backend. Your server sends the question to /v1/chat and shows the answer or routes the handoff.'
        : 'Each bot has an Integration page with its key and a copy-paste request for your backend.',
      tip: 'A key is shown once. Never put it in a browser or mobile app.',
      path: bot ? botPath(bot.id, 'integration') : '/bots',
      target: at(bot ? 'integration-key' : 'bots-catalog'),
      mood: 'thinking',
    },
    {
      title: 'You’re ready!',
      text: 'Open this guide again any time from the top bar.',
      path: '/dashboard',
      target: at('guide'),
      mood: 'happy',
    },
  ]
}
