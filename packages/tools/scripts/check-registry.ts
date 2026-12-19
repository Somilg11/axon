/**
 * CI gate: the tool registry must be complete.
 *
 * docs/phases.md P3 exit criterion — "every write tool has both a compensation
 * and a verification declared, or the build fails". Running it as a script
 * rather than only as a test means it fails the build with a readable report
 * naming each offending tool, which is what someone adding a tool at 5pm on a
 * Friday actually needs.
 */
import { createStandardRegistry } from '../src/catalogue/index.js'
import { validateRegistry } from '../src/validate.js'

const registry = createStandardRegistry()
const violations = validateRegistry(registry)

if (violations.length > 0) {
  console.error(`✗ Tool registry is invalid (${violations.length} violation(s)):\n`)
  for (const violation of violations) {
    console.error(`  ${violation.tool}`)
    console.error(`    [${violation.rule}] ${violation.message}`)
  }
  console.error('\nEvery write tool must declare a compensation, a verification,')
  console.error('an idempotency key, and audit: "always".')
  process.exit(1)
}

const writes = registry.all().filter((tool) => tool.kind === 'write')
console.log(
  `✓ Tool registry valid: ${registry.size} tools (${writes.length} writes, each with a compensation and a verification).`,
)
