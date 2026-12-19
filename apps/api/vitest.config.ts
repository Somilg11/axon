import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig } from 'vitest/config'

/**
 * Loads the workspace `.env` when it exists, without overriding anything
 * already set.
 *
 * Local runs get their configuration from the file; CI passes real environment
 * variables and has no file. A `dotenv-cli` prefix in the npm script would work
 * locally and fail in CI on the missing file — so the config does it, and
 * `pnpm test` means the same thing in both places.
 */
function loadWorkspaceEnv() {
  const path = resolve(import.meta.dirname, '../../.env')
  if (!existsSync(path)) return

  for (const line of readFileSync(path, 'utf8').split('\n')) {
    const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*)$/.exec(line)
    if (!match) continue
    const [, key, rawValue] = match
    if (process.env[key!] !== undefined) continue
    process.env[key!] = rawValue!.trim().replace(/^["']|["']$/g, '')
  }
}

loadWorkspaceEnv()

export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/**/*.test.ts'],
    // Integration tests share one Postgres. Each file provisions its own
    // organization, so files are isolated from one another — running them
    // sequentially keeps the connection count low and failure output readable.
    fileParallelism: false,
    testTimeout: 20_000,
    hookTimeout: 30_000,
  },
})
