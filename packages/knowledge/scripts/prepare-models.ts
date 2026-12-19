import { createHash } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve, dirname } from 'node:path'

// Provisioning is explicit. Serving never fetches models or executes remote model code.
const root = resolve(process.env.AXON_KNOWLEDGE_MODEL_PATH || '../../models')
const manifests: Record<string, { revision: string; weightsSha256: string }> = {}
for (const model of ['Xenova/all-MiniLM-L6-v2', 'Xenova/ms-marco-MiniLM-L-6-v2']) {
  const response = await fetch(`https://huggingface.co/api/models/${model}`)
  if (!response.ok) throw new Error(`Cannot resolve ${model}: HTTP ${response.status}`)
  const info = (await response.json()) as { sha?: string }
  if (!info.sha || !/^[a-f0-9]{40}$/.test(info.sha))
    throw new Error(`No immutable revision for ${model}`)
  let weightsSha256 = ''
  for (const file of [
    'config.json',
    'tokenizer_config.json',
    'tokenizer.json',
    'onnx/model.onnx',
  ]) {
    const download = await fetch(`https://huggingface.co/${model}/resolve/${info.sha}/${file}`)
    if (!download.ok) throw new Error(`Cannot provision ${model}/${file}: HTTP ${download.status}`)
    const bytes = Buffer.from(await download.arrayBuffer())
    const path = resolve(root, model, file)
    await mkdir(dirname(path), { recursive: true })
    await writeFile(path, bytes)
    if (file.endsWith('.onnx')) weightsSha256 = createHash('sha256').update(bytes).digest('hex')
  }
  manifests[model] = { revision: info.sha, weightsSha256 }
  console.log(`Provisioned ${model} at ${info.sha}`)
}
await writeFile(resolve(root, 'manifest.json'), JSON.stringify(manifests, null, 2) + '\n')
console.log(`Set AXON_KNOWLEDGE_MODEL_PATH=${root} for the API and gateway, then restart them.`)
