import { createHash } from 'node:crypto'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { LocalKnowledgeModels } from '../src/local-models.js'

vi.mock('@huggingface/transformers', () => ({
  env: {},
  pipeline: vi.fn(async () => async () => ({ tolist: () => [Array<number>(384).fill(1)] })),
  AutoTokenizer: { from_pretrained: async () => () => ({}) },
  AutoModelForSequenceClassification: {
    from_pretrained: async () => () => ({ logits: { data: new Float32Array([1]) } }),
  },
}))

let root: string | undefined
afterEach(async () => {
  vi.unstubAllEnvs()
  if (root) await rm(root, { recursive: true, force: true })
})

async function fixture(corrupted: boolean) {
  root = await mkdtemp(join(tmpdir(), 'axon-model-integrity-'))
  vi.stubEnv('AXON_KNOWLEDGE_MODEL_PATH', root)
  const weights = Buffer.from('controlled model fixture')
  const hash = createHash('sha256').update(weights).digest('hex')
  const manifest: Record<string, { weightsSha256: string }> = {}
  for (const model of ['Xenova/all-MiniLM-L6-v2', 'Xenova/ms-marco-MiniLM-L-6-v2']) {
    await mkdir(join(root, model, 'onnx'), { recursive: true })
    await writeFile(join(root, model, 'config.json'), '{}')
    await writeFile(join(root, model, 'onnx/model.onnx'), weights)
    manifest[model] = { weightsSha256: corrupted ? 'a'.repeat(64) : hash }
  }
  await writeFile(join(root, 'manifest.json'), JSON.stringify(manifest))
  return new LocalKnowledgeModels()
}

describe('local model integrity', () => {
  it('refuses weights that do not match the recorded fingerprint', async () => {
    await expect((await fixture(true)).embed(['Policy'])).rejects.toThrow()
  })
  it('loads a provisioned model whose weights match its recorded fingerprint', async () => {
    expect(await (await fixture(false)).embed(['Policy'])).toHaveLength(1)
  })
})
