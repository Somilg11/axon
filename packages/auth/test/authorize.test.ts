import { describe, expect, it } from 'vitest'
import { ACTIONS, RESOURCES, type Action, type Resource } from '../src/permissions.js'
import { ROLES, ROLE_PERMISSIONS, type Role } from '../src/roles.js'
import { approvalCapFor, authorize } from '../src/authorize.js'
import type { MembershipGrant, Principal, ResourceRef } from '../src/relations.js'

const ORG = 'org_TEST00000000000000000000'
const OTHER_ORG = 'org_OTHER0000000000000000000'
const WORKSPACE = 'ws_TEST000000000000000000000'
const OTHER_WORKSPACE = 'ws_OTHER00000000000000000000'
const QUEUE = 'q_TEST0000000000000000000000'
const OTHER_QUEUE = 'q_OTHER000000000000000000000'
const USER = 'usr_TEST00000000000000000000'

function principal(grants: Partial<MembershipGrant>[]): Principal {
  return {
    userId: USER,
    organizationId: ORG,
    memberships: grants.map((grant) => ({
      role: 'VIEWER' as Role,
      organizationId: ORG,
      ...grant,
    })),
  }
}

function resource(overrides: Partial<ResourceRef> = {}): ResourceRef {
  return {
    type: 'conversation',
    id: 'cnv_TEST00000000000000000000',
    organizationId: ORG,
    workspaceId: WORKSPACE,
    queueId: QUEUE,
    ...overrides,
  }
}

/**
 * The Phase 2 exit criterion: every role × every resource × every action,
 * asserted.
 *
 * The matrix is generated from ROLE_PERMISSIONS rather than hand-written, so it
 * cannot drift from the table it is checking. What it proves is that the
 * authorization function agrees with the declared table for all 864 cells —
 * which is what makes an accidental grant show up as a failing test rather than
 * as an incident.
 */
describe('authorization matrix', () => {
  const cells: Array<{ role: Role; resource: Resource; action: Action }> = []
  for (const role of ROLES) {
    for (const res of RESOURCES) {
      for (const action of ACTIONS) cells.push({ role, resource: res, action })
    }
  }

  it(`covers every role × resource × action (${ROLES.length}×${RESOURCES.length}×${ACTIONS.length})`, () => {
    expect(cells).toHaveLength(ROLES.length * RESOURCES.length * ACTIONS.length)
  })

  it('agrees with the declared permission table on every cell', () => {
    const disagreements: string[] = []

    for (const cell of cells) {
      const declared = ROLE_PERMISSIONS[cell.role].includes(`${cell.resource}:${cell.action}`)

      const decision = authorize({
        // Organization-wide grant with both attributes satisfied, so this test
        // isolates the ROLE dimension; scope and attributes have their own.
        principal: principal([
          {
            role: cell.role,
            workspaceId: null,
            queueId: null,
            piiAccess: true,
            approvalCapMinor: 10_000_000,
          },
        ]),
        resource: resource({ type: cell.resource as ResourceRef['type'] }),
        action: cell.action,
        amountMinor: 1000,
      })

      if (decision.allowed !== declared) {
        disagreements.push(
          `${cell.role} ${cell.resource}:${cell.action} — table says ${declared}, authorize says ${decision.allowed} (${decision.reason})`,
        )
      }
    }

    expect(disagreements).toEqual([])
  })

  it('denies by default: no role holds every permission', () => {
    for (const role of ROLES) {
      const held = ROLE_PERMISSIONS[role].length
      const total = RESOURCES.length * ACTIONS.length
      expect(held).toBeLessThan(total)
    }
  })

  it('keeps finance out of ticket content', () => {
    // BILLING_MANAGER exists precisely so someone can manage the wallet without
    // reading customer conversations (§8.2).
    const decision = authorize({
      principal: principal([{ role: 'BILLING_MANAGER', workspaceId: null }]),
      resource: resource(),
      action: 'read',
    })
    expect(decision.allowed).toBe(false)
    expect(decision.reason).toBe('role_lacks_permission')
  })

  it('keeps QA reviewers unable to act on what they review', () => {
    // A reviewer who can also fix the thing they are reviewing is not an
    // independent check.
    const reviewer = principal([{ role: 'QA_REVIEWER', workspaceId: null }])
    expect(authorize({ principal: reviewer, resource: resource(), action: 'read' }).allowed).toBe(
      true,
    )
    expect(authorize({ principal: reviewer, resource: resource(), action: 'write' }).allowed).toBe(
      false,
    )
  })
})

describe('tenant scope', () => {
  it('refuses an object belonging to another organization', () => {
    const decision = authorize({
      principal: principal([{ role: 'ORG_OWNER', workspaceId: null }]),
      resource: resource({ organizationId: OTHER_ORG }),
      action: 'read',
    })
    // Even the owner. Tenant scope is checked before anything else, so no role
    // can reach across it.
    expect(decision.allowed).toBe(false)
    expect(decision.reason).toBe('cross_tenant')
  })
})

describe('relation scope', () => {
  it('lets an organization-wide grant reach every workspace', () => {
    const decision = authorize({
      principal: principal([{ role: 'SUPPORT_AGENT', workspaceId: null }]),
      resource: resource({ workspaceId: OTHER_WORKSPACE, queueId: OTHER_QUEUE }),
      action: 'read',
    })
    expect(decision.allowed).toBe(true)
  })

  it('confines a workspace grant to its own workspace', () => {
    const decision = authorize({
      principal: principal([{ role: 'SUPPORT_LEAD', workspaceId: WORKSPACE }]),
      resource: resource({ workspaceId: OTHER_WORKSPACE }),
      action: 'read',
    })
    expect(decision.allowed).toBe(false)
    expect(decision.reason).toBe('no_grant_reaches_resource')
  })

  it('confines a queue grant to its own queue', () => {
    const grant = { role: 'SUPPORT_AGENT' as Role, workspaceId: WORKSPACE, queueId: QUEUE }
    expect(
      authorize({ principal: principal([grant]), resource: resource(), action: 'write' }).allowed,
    ).toBe(true)
    expect(
      authorize({
        principal: principal([grant]),
        resource: resource({ queueId: OTHER_QUEUE }),
        action: 'write',
      }).allowed,
    ).toBe(false)
  })

  it('does not let a queue-scoped member claim an unrouted ticket', () => {
    const decision = authorize({
      principal: principal([{ role: 'SUPPORT_AGENT', workspaceId: WORKSPACE, queueId: QUEUE }]),
      resource: resource({ queueId: null }),
      action: 'write',
    })
    expect(decision.allowed).toBe(false)
  })

  it('lets an assignee work a ticket outside their queue', () => {
    // Otherwise every cross-queue reassignment needs a membership change, and
    // in practice someone grants workspace-wide access to avoid the friction.
    const decision = authorize({
      principal: principal([{ role: 'SUPPORT_AGENT', workspaceId: WORKSPACE, queueId: QUEUE }]),
      resource: resource({ queueId: OTHER_QUEUE, assigneeId: USER }),
      action: 'read',
    })
    expect(decision.allowed).toBe(true)
  })

  it('does not let assignment grant capability the role lacks', () => {
    // Assignment extends REACH, not power. An assigned viewer still cannot write.
    const decision = authorize({
      principal: principal([{ role: 'VIEWER', workspaceId: WORKSPACE, queueId: QUEUE }]),
      resource: resource({ queueId: OTHER_QUEUE, assigneeId: USER }),
      action: 'write',
    })
    expect(decision.allowed).toBe(false)
    expect(decision.reason).toBe('role_lacks_permission')
  })

  it('takes the strongest reaching grant when several apply', () => {
    const decision = authorize({
      principal: principal([
        { role: 'VIEWER', workspaceId: null },
        { role: 'SUPPORT_LEAD', workspaceId: WORKSPACE, approvalCapMinor: 500_000 },
      ]),
      resource: resource(),
      action: 'write',
    })
    expect(decision.allowed).toBe(true)
    expect(decision.viaRole).toBe('SUPPORT_LEAD')
  })
})

describe('attribute gates', () => {
  it('requires the pii_access attribute, not merely the role', () => {
    const withoutAttribute = authorize({
      principal: principal([{ role: 'SUPPORT_LEAD', workspaceId: null, piiAccess: false }]),
      resource: resource({ type: 'pii' }),
      action: 'read',
    })
    expect(withoutAttribute.allowed).toBe(false)
    expect(withoutAttribute.reason).toBe('pii_access_not_granted')

    const withAttribute = authorize({
      principal: principal([{ role: 'SUPPORT_LEAD', workspaceId: null, piiAccess: true }]),
      resource: resource({ type: 'pii' }),
      action: 'read',
    })
    expect(withAttribute.allowed).toBe(true)
  })

  it('bounds approval by the numeric cap, not by the role name', () => {
    // §23.2: a lead with a ₹100,000 cap may approve ₹85,000; the same role with
    // a ₹10,000 cap may not. RBAC answers who, the attribute answers how much.
    const lead = (cap: number) =>
      principal([{ role: 'SUPPORT_LEAD', workspaceId: null, approvalCapMinor: cap }])

    expect(
      authorize({
        principal: lead(10_000_000),
        resource: resource({ type: 'refund' }),
        action: 'approve',
        amountMinor: 8_500_000,
      }).allowed,
    ).toBe(true)

    const overCap = authorize({
      principal: lead(1_000_000),
      resource: resource({ type: 'refund' }),
      action: 'approve',
      amountMinor: 8_500_000,
    })
    expect(overCap.allowed).toBe(false)
    expect(overCap.reason).toBe('exceeds_approval_cap')
  })

  it('refuses an approval check with no amount rather than assuming one', () => {
    const decision = authorize({
      principal: principal([{ role: 'SUPPORT_LEAD', workspaceId: null, approvalCapMinor: 100 }]),
      resource: resource({ type: 'refund' }),
      action: 'approve',
    })
    expect(decision.allowed).toBe(false)
    expect(decision.reason).toBe('amount_required')
  })

  it('denies approval to a member with no cap at all', () => {
    const decision = authorize({
      principal: principal([{ role: 'SUPPORT_LEAD', workspaceId: null, approvalCapMinor: null }]),
      resource: resource({ type: 'refund' }),
      action: 'approve',
      amountMinor: 1,
    })
    expect(decision.reason).toBe('no_approval_cap')
  })

  it('reports the highest cap among reaching grants', () => {
    const person = principal([
      { role: 'SUPPORT_LEAD', workspaceId: WORKSPACE, approvalCapMinor: 500_000 },
      { role: 'SUPPORT_LEAD', workspaceId: null, approvalCapMinor: 2_000_000 },
    ])
    expect(approvalCapFor(person, resource({ type: 'refund' }))).toBe(2_000_000)
    expect(approvalCapFor(principal([{ role: 'VIEWER' }]), resource({ type: 'refund' }))).toBeNull()
  })
})

describe('denials carry a stable reason', () => {
  it('names why, so the reason can be logged, tested, and shown', () => {
    const reasons = new Set<string>()
    reasons.add(
      authorize({
        principal: principal([{ role: 'VIEWER', workspaceId: null }]),
        resource: resource({ organizationId: OTHER_ORG }),
        action: 'read',
      }).reason,
    )
    reasons.add(
      authorize({
        principal: principal([{ role: 'VIEWER', workspaceId: OTHER_WORKSPACE }]),
        resource: resource(),
        action: 'read',
      }).reason,
    )
    reasons.add(
      authorize({
        principal: principal([{ role: 'VIEWER', workspaceId: null }]),
        resource: resource(),
        action: 'delete',
      }).reason,
    )

    expect([...reasons].sort()).toEqual([
      'cross_tenant',
      'no_grant_reaches_resource',
      'role_lacks_permission',
    ])
  })
})
