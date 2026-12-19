import { LocalKnowledgeModels, validateVectors } from '../src/index.js'

const models = new LocalKnowledgeModels()
const texts = [
  'Refund requests must arrive within 30 days of delivery.',
  'Subscriptions renew monthly.',
]
const vectors = validateVectors(await models.embed(texts), texts.length)
const scores = await models.rerank('How long do I have to get my money back?', texts)
if (scores.length !== 2 || !scores.every(Number.isFinite) || scores[0]! <= scores[1]!) {
  throw new Error(`Local reranker failed the smoke check: ${JSON.stringify(scores)}`)
}
console.log(
  JSON.stringify({ embeddingModel: models.embeddingModel, dimensions: vectors[0]!.length, scores }),
)
