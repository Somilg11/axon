/**
 * Generates openapi.json from the Zod registry.
 * `--check` regenerates in memory and diffs — the CI drift gate.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildOpenApiDocument } from '../src/openapi.js'

const here = dirname(fileURLToPath(import.meta.url))
const outputPath = resolve(here, '../generated/openapi.json')

const document = JSON.stringify(buildOpenApiDocument(), null, 2) + '\n'

if (process.argv.includes('--check')) {
  if (!existsSync(outputPath)) {
    console.error('✗ openapi.json missing. Run `pnpm --filter @axon/contracts generate`.')
    process.exit(1)
  }
  if (readFileSync(outputPath, 'utf8') !== document) {
    console.error('✗ OpenAPI drift: generated spec differs from the committed one.')
    console.error('  Run `pnpm --filter @axon/contracts generate` and commit the result.')
    process.exit(1)
  }
  console.log('✓ OpenAPI spec is in sync.')
} else {
  mkdirSync(dirname(outputPath), { recursive: true })
  writeFileSync(outputPath, document)
  console.log(`✓ Wrote ${outputPath}`)
}
