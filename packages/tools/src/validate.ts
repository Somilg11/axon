/**
 * Registry invariants, checked in CI.
 *
 * docs/phases.md P3 exit criterion: "every write tool has both a compensation
 * and a verification declared, or the build fails". These are the rules that
 * are cheap to state and expensive to discover missing at three in the morning,
 * so they are asserted at build time rather than trusted to review.
 */
import type { AnyToolDefinition } from './types.js'
import type { ToolRegistry } from './registry.js'

export interface RegistryViolation {
  tool: string
  rule: string
  message: string
}

export function validateRegistry(registry: ToolRegistry): RegistryViolation[] {
  const violations: RegistryViolation[] = []
  const names = new Set(registry.all().map((tool) => tool.name))

  for (const tool of registry.all()) {
    const fail = (rule: string, message: string) =>
      violations.push({ tool: tool.name, rule, message })

    if (tool.kind === 'write') {
      // Without an inverse, a failed run cannot be undone and the compensation
      // step of §3.3 has nothing to call.
      if (!tool.compensation) {
        fail('write_requires_compensation', 'A write tool must declare a compensating action.')
      } else if (!names.has(tool.compensation)) {
        fail(
          'compensation_must_exist',
          `Compensation "${tool.compensation}" is not a registered tool.`,
        )
      }

      // Without verification there is no independent proof the world changed,
      // and §14.1 makes an unverified write a SEV2.
      if (!tool.verification) {
        fail('write_requires_verification', 'A write tool must declare how to verify it.')
      } else if (!names.has(tool.verification.tool)) {
        fail(
          'verification_must_exist',
          `Verification tool "${tool.verification.tool}" is not registered.`,
        )
      }

      // A retry without a key double-applies. This is the double-refund rule.
      if (!tool.idempotency || tool.idempotency.keyFrom.length === 0) {
        fail('write_requires_idempotency', 'A write tool must declare its idempotency key.')
      }

      if (tool.audit !== 'always') {
        fail('write_requires_audit', 'Writes are always audited (§14.1).')
      }

      if (tool.riskClass === 'READ_ONLY') {
        fail('write_cannot_be_read_only', 'A write tool cannot be classed READ_ONLY.')
      }
    }

    if (tool.kind === 'read' && tool.riskClass !== 'READ_ONLY') {
      fail('read_must_be_read_only', 'A read tool must be classed READ_ONLY.')
    }

    // A HIGH_IRREVERSIBLE tool that could execute without a human is the single
    // most dangerous thing this registry could contain (§7.1).
    if (tool.riskClass === 'HIGH_IRREVERSIBLE' && !tool.approval) {
      fail('high_risk_requires_approval', 'HIGH_IRREVERSIBLE tools always require human approval.')
    }

    if (tool.authorization.roles.length === 0) {
      fail('tool_requires_grant', 'A tool nobody may call is dead code; remove it.')
    }

    if (tool.timeoutMs <= 0 || tool.timeoutMs > 60_000) {
      fail('timeout_must_be_bounded', 'Timeout must be between 1ms and 60s.')
    }

    if (!isStrictObjectSchema(tool)) {
      // Unknown fields must be rejected, not stripped: silently dropping one
      // lets an attacker smuggle a parameter past validation (§5.3 step 3).
      fail('input_schema_must_be_strict', 'Input schema must reject unknown fields.')
    }
  }

  return violations
}

function isStrictObjectSchema(tool: AnyToolDefinition): boolean {
  const schema = tool.inputSchema as { _def?: { unknownKeys?: string; typeName?: string } }
  if (schema?._def?.typeName !== 'ZodObject') return false
  return schema._def.unknownKeys === 'strict'
}

/** Throwing form, for the CI entrypoint. */
export function assertRegistryValid(registry: ToolRegistry): void {
  const violations = validateRegistry(registry)
  if (violations.length === 0) return

  const report = violations
    .map((violation) => `  ${violation.tool}: [${violation.rule}] ${violation.message}`)
    .join('\n')
  throw new Error(`Tool registry is invalid:\n${report}`)
}
