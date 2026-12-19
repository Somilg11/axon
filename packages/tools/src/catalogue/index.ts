import { ToolRegistry } from '../registry.js'
import { controlTools } from './control.js'
import { readTools } from './reads.js'
import { writeTools } from './writes.js'
import { searchKnowledge } from './knowledge.js'

export * from './reads.js'
export * from './writes.js'
export * from './control.js'
export * from './knowledge.js'

/**
 * The standard catalogue.
 *
 * Phase 3 ships every READ tool, the LOW_REVERSIBLE writes, and the MEDIUM
 * writes needed for compensation to be real. What is deliberately absent:
 * HIGH_IRREVERSIBLE tools (`close_account`, `reset_credentials`,
 * `issue_credit_note`) and anything bulk. Those arrive with the policy engine
 * and the approval inbox in Phase 8 — declaring them now would mean a tool
 * whose only safeguard is that nobody has called it yet.
 */
export function createStandardRegistry(): ToolRegistry {
  const registry = new ToolRegistry()
  registry.registerAll(readTools)
  registry.registerAll(writeTools)
  registry.registerAll(controlTools)
  registry.register(searchKnowledge)
  return registry
}
