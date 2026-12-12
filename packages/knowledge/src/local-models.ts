import { ConfigurationError } from '@axon/core'
import { createHash } from 'node:crypto'
import { createReadStream, existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { KnowledgeModels } from './retrieval.js'

/** Local ONNX inference keeps article text off hosted providers. Model files must be provisioned before serving requests. */
export class LocalKnowledgeModels implements KnowledgeModels {
  private readonly model = 'Xenova/all-MiniLM-L6-v2'
  private readonly root =
    process.env.AXON_KNOWLEDGE_MODEL_PATH ||
    fileURLToPath(new URL('../../../models/', import.meta.url))
  readonly embeddingModel: string
  readonly rerankerModel: string

  constructor() {
    let version = 'unprovisioned'
    let rerankerVersion = 'unprovisioned'
    try {
      const manifest = JSON.parse(readFileSync(join(this.root, 'manifest.json'), 'utf8')) as Record<
        string,
        { weightsSha256?: string }
      >
      const hash = manifest[this.model]?.weightsSha256
      if (hash && /^[a-f0-9]{64}$/.test(hash)) version = hash
      const rerankerHash = manifest['Xenova/ms-marco-MiniLM-L-6-v2']?.weightsSha256
      if (rerankerHash && /^[a-f0-9]{64}$/.test(rerankerHash)) rerankerVersion = rerankerHash
    } catch {
      /* Missing local models are reported when a knowledge operation needs them. */
    }
    this.embeddingModel = `${this.model}@${version}`
    this.rerankerModel = `Xenova/ms-marco-MiniLM-L-6-v2@${rerankerVersion}`
  }

  ready() {
    return (
      !this.embeddingModel.endsWith('@unprovisioned') &&
      !this.rerankerModel.endsWith('@unprovisioned') &&
      [this.model, 'Xenova/ms-marco-MiniLM-L-6-v2'].every(
        (model) =>
          existsSync(join(this.root, model, 'config.json')) &&
          existsSync(join(this.root, model, 'onnx/model.onnx')),
      )
    )
  }

  private async load() {
    if (!this.ready())
      throw new ConfigurationError('Local knowledge models have not been provisioned.')
    // A partial reprovision must not silently mix new weights with an old vector namespace.
    await Promise.all(
      [this.embeddingModel, this.rerankerModel].map(async (fingerprint) => {
        const [model, expected] = fingerprint.split('@')
        const hash = createHash('sha256')
        for await (const bytes of createReadStream(join(this.root, model!, 'onnx/model.onnx')))
          hash.update(bytes)
        if (hash.digest('hex') !== expected)
          throw new ConfigurationError(
            'Local model weights do not match their recorded fingerprint.',
          )
      }),
    )
    const { pipeline, AutoTokenizer, AutoModelForSequenceClassification, env } =
      await import('@huggingface/transformers')
    // Serving must not download mutable remote artifacts as a side effect of a tenant request.
    env.allowRemoteModels = false
    env.localModelPath = this.root
    const [embed, tokenizer, reranker] = await Promise.all([
      pipeline('feature-extraction', this.model, { dtype: 'fp32' }),
      AutoTokenizer.from_pretrained('Xenova/ms-marco-MiniLM-L-6-v2'),
      AutoModelForSequenceClassification.from_pretrained('Xenova/ms-marco-MiniLM-L-6-v2', {
        dtype: 'fp32',
      }),
    ])
    return { embed, tokenizer, reranker }
  }

  private loaded?: ReturnType<LocalKnowledgeModels['load']>

  private async models() {
    this.loaded ??= this.load().catch(() => {
      this.loaded = undefined
      throw new ConfigurationError(
        'Local knowledge models are unavailable. Provision AXON_KNOWLEDGE_MODEL_PATH before indexing or searching.',
      )
    })
    return this.loaded
  }

  async embed(texts: string[]): Promise<number[][]> {
    if (!texts.length) return []
    const { embed } = await this.models()
    const result = await embed(texts, { pooling: 'mean', normalize: true })
    return result.tolist() as number[][]
  }

  async rerank(query: string, passages: string[]): Promise<number[]> {
    if (!passages.length) return []
    const { tokenizer, reranker } = await this.models()
    const inputs = tokenizer(
      passages.map(() => query),
      {
        text_pair: passages,
        padding: true,
        truncation: true,
        max_length: 512,
      },
    )
    const { logits } = await reranker(inputs)
    return Array.from(logits.data as Float32Array, (score) => 1 / (1 + Math.exp(-score)))
  }
}
