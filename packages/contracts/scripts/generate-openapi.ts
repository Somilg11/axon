/**
 * Generates openapi.json from the Zod registry.
 *
 * `--check` is the CI drift gate, and it compares a fresh generation against
 * the spec AS COMMITTED (`git show HEAD:…`), not against the file on disk.
 *
 * The distinction is the whole point. Turbo runs `generate` before `typecheck`
 * and `test`, so by the time the gate runs, the on-disk file has just been
 * rewritten from the same schemas the gate is about to generate from — a
 * comparison against disk is a comparison of a file with itself, and passes
 * unconditionally. It did, for three phases, without anyone noticing, which
 * is exactly the failure mode a drift gate exists to prevent.
 */
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildOpenApiDocument } from '../src/openapi.js'

const here = dirname(fileURLToPath(import.meta.url))
const outputPath = resolve(here, '../generated/openapi.json')
/** Repo-root-relative, which is what `git show HEAD:<path>` expects from any cwd. */
const committedPath = 'packages/contracts/generated/openapi.json'

const document = JSON.stringify(buildOpenApiDocument(), null, 2) + '\n'

if (process.argv.includes('--check')) {
  let committed: string
  try {
    committed = execFileSync('git', ['show', `HEAD:${committedPath}`], { encoding: 'utf8' })
  } catch {
    console.error(`✗ ${committedPath} is not committed at HEAD.`)
    console.error('  Run `pnpm --filter @axon/contracts generate` and commit the result.')
    process.exit(1)
  }

  if (committed !== document) {
    console.error('✗ OpenAPI drift: the schemas no longer match the committed spec.')
    console.error('  Run `pnpm --filter @axon/contracts generate` and commit the result.')
    process.exit(1)
  }

  console.log('✓ OpenAPI spec matches the committed baseline.')
} else {
  mkdirSync(dirname(outputPath), { recursive: true })
  writeFileSync(outputPath, document)
  console.log(`✓ Wrote ${outputPath}`)
}
