import { it, expect } from 'vitest'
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
