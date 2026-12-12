import { describe, expect, it } from 'vitest'
import { AGENT_ROLES, type AgentRole } from '../src/types.js'
import { createStandardRegistry } from '../src/catalogue/index.js'
import { validateRegistry } from '../src/validate.js'

const registry = createStandardRegistry()

/**
 * Phase 3 exit criterion: every write tool declares a compensation and a
 * verification, or the build fails.
 *
 * This runs in CI as well as here — a tool added without them is a build
 * failure, not a review comment.
 */
describe('registry invariants', () => {
  it('has no violations', () => {
    expect(validateRegistry(registry)).toEqual([])
  })

  it('gives every write tool a compensation that exists', () => {
    const names = new Set(registry.all().map((tool) => tool.name))
    for (const tool of registry.all().filter((t) => t.kind === 'write')) {
      expect(tool.compensation, `${tool.name} has no compensation`).toBeDefined()
      expect(names.has(tool.compensation!)).toBe(true)
    }
  })

  it('gives every write tool a verification that exists', () => {
    const names = new Set(registry.all().map((tool) => tool.name))
    for (const tool of registry.all().filter((t) => t.kind === 'write')) {
      expect(tool.verification, `${tool.name} has no verification`).toBeDefined()
      expect(names.has(tool.verification!.tool)).toBe(true)
    }
  })

  it('gives every write tool an idempotency key and always audits it', () => {
    for (const tool of registry.all().filter((t) => t.kind === 'write')) {
      expect(tool.idempotency?.keyFrom.length, `${tool.name}`).toBeGreaterThan(0)
      expect(tool.audit).toBe('always')
    }
  })

  it('rejects unknown argument fields on every tool', () => {
    // Silently stripping an unexpected field lets an attacker smuggle a
    // parameter past validation into something downstream that reads it.
    for (const tool of registry.all()) {
      const schema = tool.inputSchema as { _def: { unknownKeys?: string } }
      expect(schema._def.unknownKeys, `${tool.name} is not strict`).toBe('strict')
    }
  })

  it('ships no HIGH_IRREVERSIBLE tool yet', () => {
    // They arrive with the approval inbox in Phase 8. A tool whose only
    // safeguard is that nobody has called it is not safeguarded.
    expect(registry.all().filter((tool) => tool.riskClass === 'HIGH_IRREVERSIBLE')).toEqual([])
  })
})

/**
 * Phase 3 exit criterion: every agent role × every tool, allowed or denied,
 * asserted (§8.3).
 */
describe('tool authorization matrix', () => {
  const EXPECTED: Record<AgentRole, readonly string[]> = {
    // Read-only, and only the two things triage reasons about.
    triage_agent: ['get_customer', 'get_ticket', 'list_customer_tickets', 'create_escalation'],
    investigation_agent: [
      'get_customer',
      'get_order',
      'get_payment',
      'get_refund',
      'check_webhook_status',
      'get_ticket',
      'list_customer_tickets',
      'add_internal_note',
      'create_escalation',
    ],
    knowledge_agent: ['get_ticket', 'create_escalation', 'search_knowledge'],
    resolution_agent: [
      'search_knowledge',
      'get_customer',
      'get_order',
      'get_payment',
      'get_refund',
      'check_webhook_status',
      'get_ticket',
      'list_customer_tickets',
      'retry_payment_webhook',
      'update_order_status',
      'update_ticket',
      'add_internal_note',
      'create_refund',
      'void_refund',
      'create_escalation',
    ],
    escalation_agent: [
      'get_customer',
      'get_order',
      'get_payment',
      'get_refund',
      'check_webhook_status',
      'get_ticket',
      'list_customer_tickets',
      'update_ticket',
      'add_internal_note',
      'create_escalation',
    ],
    // Reads only, by design: a verifier that can write is not an independent
    // check on the thing it verifies (§4.2).
    verification_agent: [
      'search_knowledge',
      'get_customer',
      'get_order',
      'get_payment',
      'get_refund',
      'check_webhook_status',
      'get_ticket',
      'list_customer_tickets',
      'create_escalation',
    ],
    human_operator: registry.all().map((tool) => tool.name),
  }

  it.each(AGENT_ROLES)('grants %s exactly its declared tools', (role) => {
    const granted = registry
      .forRole(role)
      .map((tool) => tool.name)
      .sort()
    expect(granted).toEqual([...EXPECTED[role]].sort())
  })

  it('never shows triage a tool that moves money', () => {
    // The triage agent is not instructed to avoid create_refund; it is never
    // shown it (§4.3).
    const names = registry.forRole('triage_agent').map((tool) => tool.name)
    expect(names).not.toContain('create_refund')
    expect(names).not.toContain('retry_payment_webhook')
  })

  it('gives the verification agent no write tool at all', () => {
    expect(registry.forRole('verification_agent').filter((tool) => tool.kind === 'write')).toEqual(
      [],
    )
  })

  it('refuses a tool the role does not hold', () => {
    expect(() => registry.resolve('create_refund', 'triage_agent')).toThrow(/does not hold/)
  })

  it('treats an unregistered name as not found, never as permitted', () => {
    // Anything outside the registry is PROHIBITED (§7.1); there is no runtime
    // discovery and no way to add one.
    expect(() => registry.resolve('drop_all_tables', 'resolution_agent')).toThrow()
    expect(registry.get('drop_all_tables')).toBeUndefined()
  })
})

describe('registry validation catches bad declarations', () => {
  it('fails a write tool with no compensation', async () => {
    const { ToolRegistry } = await import('../src/registry.js')
    const { z } = await import('zod')

    const broken = new ToolRegistry()
    broken.register({
      name: 'dangerous_write',
      version: 1,
      kind: 'write',
      riskClass: 'MEDIUM',
      description: 'A write with nothing declared.',
      inputSchema: z.object({}).strict(),
      outputSchema: z.unknown(),
      authorization: { roles: ['resolution_agent'] },
      timeoutMs: 1000,
      audit: 'never',
      execute: async () => ({}),
    })

    const rules = validateRegistry(broken).map((violation) => violation.rule)
    expect(rules).toEqual(
      expect.arrayContaining([
        'write_requires_compensation',
        'write_requires_verification',
        'write_requires_idempotency',
        'write_requires_audit',
      ]),
    )
  })
})
