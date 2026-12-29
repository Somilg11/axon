import { describe, it, expect } from 'vitest'
import { faqExcerpt } from '../src/faq.js'
it('selects one full applicable section and keeps its qualifier', () => {
  const source =
    '# Delivery\nDelivery takes 30 to 45 minutes. Weather can delay delivery.\n\n# Pickup\nPickup is available at the front desk.'
  const hits = [
    {
      id: 'delivery',
      content: '# Delivery\nDelivery takes 30 to 45 minutes. Weather can delay delivery.',
    },
    { id: 'pickup', content: '# Pickup\nPickup is available at the front desk.' },
  ]
  expect(faqExcerpt('How long does delivery take?', source, hits)).toEqual({
    text: 'Delivery takes 30 to 45 minutes. Weather can delay delivery.',
    chunkId: 'delivery',
  })
  expect(faqExcerpt('Pickup?', source, hits)?.chunkId).toBe('pickup')
  expect(faqExcerpt('Is parking free?', source, hits)).toBeNull()
})
it('hands off on conflicting, incomplete or oversized sections', () => {
  const source = '# A\nDelivery takes 30 minutes.\n# B\nDelivery takes 60 minutes.'
  expect(faqExcerpt('Delivery?', source, [{ id: 'a', content: source }])).toBeNull()
  expect(
    faqExcerpt('Delivery?', 'Delivery takes 30 minutes only after confirmation.', [
      { id: 'a', content: 'Delivery takes 30 minutes' },
    ]),
  ).toBeNull()
  expect(
    faqExcerpt('Delivery?', 'Delivery ' + 'word '.repeat(200), [
      { id: 'a', content: 'Delivery ' + 'word '.repeat(200) },
    ]),
  ).toBeNull()
})

describe('natural phrasing', () => {
  const source = [
    '# Opening hours\nWe are at the counter from 9 am to 6 pm.',
    '# Returns\nSend an item back within 30 days for a full refund.',
    '# Delivery\nDelivery takes 30 to 45 minutes.',
  ].join('\n\n')
  const hits = [{ id: 'chunk', content: source }]
  const ask = (question: string) => faqExcerpt(question, source, hits)?.text ?? null

  it.each([
    ['What are your opening hours?', 'We are at the counter from 9 am to 6 pm.'],
    ['What is the return policy?', 'Send an item back within 30 days for a full refund.'],
    ['How long do deliveries take?', 'Delivery takes 30 to 45 minutes.'],
  ])('answers %s', (question, answer) => expect(ask(question)).toBe(answer))

  it.each([
    'How much does delivery cost?',
    'Is delivery free?',
    'Can I return an opened item without a receipt?',
    'Where is parking?',
    'Do you deliver on Sundays?',
  ])('still hands off %s', (question) => expect(ask(question)).toBeNull())
})
