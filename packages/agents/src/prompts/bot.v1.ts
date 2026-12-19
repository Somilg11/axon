/** Fixed public example. Never interpolate private data into this prompt. */
export const deliveryExample = {
  question: 'How long does delivery take?',
  excerpt: 'Delivery takes 30 to 45 minutes.',
  id: 'delivery',
  version: 'delivery/1',
} as const
export const deliveryPrompt =
  'delivery/1. Select evidence for the question using only the supplied quotation. Return JSON with evidenceId equal to delivery if supported, otherwise handoff. No other fields. ' +
  JSON.stringify(deliveryExample)
