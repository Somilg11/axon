import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig } from 'vitest/config'

/** Loads the workspace .env when present; CI passes real environment variables. */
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
    // Gateway tests share one Postgres; each provisions its own organization.
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
})
