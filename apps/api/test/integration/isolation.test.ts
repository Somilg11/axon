import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { newId } from '@axon/core'
import { appendAudit, verifyAuditChain, withTenant, type PrismaClient } from '@axon/db'
import { createPrismaClient } from '@axon/db'
import {
  createHarness,
  createScenario,
  hasDatabase,
  ownerClient,
  type TestHarness,
} from './harness.js'

/**
 * Phase 2 exit criterion: a cross-tenant read fails at the RLS layer even with
 * the application filter deliberately removed.
 *
 * This is the test that decides whether isolation is real or theatre. Every
 * query in the service layer goes through `tenantWhere()`, so an ordinary test
 * proves only that the filter works. Here the filter is removed on purpose —
 * raw SQL with no organization predicate, plus Prisma calls with no `where` —
 * and the database is expected to return nothing anyway.
 */
describe.skipIf(!hasDatabase)('row-level security', () => {
  let alpha: TestHarness
  let beta: TestHarness
  /** The APPLICATION role: subject to RLS, like the running API. */
  let appClient: PrismaClient

  beforeAll(async () => {
    alpha = await createHarness()
    beta = await createHarness()
    appClient = createPrismaClient({ databaseUrl: process.env.DATABASE_URL! })
  })

  afterAll(async () => {
    await appClient?.$disconnect()
    await alpha?.close()
    await beta?.close()
  })

  it('returns nothing at all when no tenant is set', async () => {
    await createScenario(alpha, { failedWebhook: false })

    // No transaction, no `app.organization_id`. `current_setting(..., true)`
    // yields NULL, and `column = NULL` is never true — so the policy denies by
    // default rather than falling open.
    const orders = await appClient.order.findMany()
    expect(orders).toEqual([])

    const rows = await appClient.$queryRaw<Array<{ count: bigint }>>`
      SELECT count(*) AS count FROM orders
    `
    expect(Number(rows[0]!.count)).toBe(0)
  })

  it('hides another tenant’s rows even with the application filter removed', async () => {
    const betaScenario = await createScenario(beta, { failedWebhook: false })

    await withTenant(appClient, { organizationId: alpha.organizationId }, async (db) => {
      // Deliberately unfiltered: no organizationId, no workspaceId, nothing.
      // If the application filter were the only control, this would return
      // beta's order.
      const all = await db.order.findMany()
      expect(all.every((order) => order.organizationId === alpha.organizationId)).toBe(true)
      expect(all.some((order) => order.id === betaScenario.orderId)).toBe(false)

      // And by primary key, which bypasses every notion of a filter.
      const direct = await db.order.findUnique({ where: { id: betaScenario.orderId } })
      expect(direct).toBeNull()

      // And in raw SQL, which bypasses the ORM entirely.
      const raw = await db.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM orders WHERE id = ${betaScenario.orderId}
      `
      expect(raw).toEqual([])
    })
  })

  it('refuses to write a row into another tenant', async () => {
    // The WITH CHECK half of the policy. Reading is not the only direction that
    // matters: a forged organizationId on an INSERT would be worse.
    await expect(
      withTenant(appClient, { organizationId: alpha.organizationId }, (db) =>
        db.customer.create({
          data: {
            id: newId('cus'),
            organizationId: beta.organizationId,
            workspaceId: beta.workspaceId,
            name: 'Planted',
          },
        }),
      ),
    ).rejects.toThrow()
  })

  it('does not leak the setting across transactions on a pooled connection', async () => {
    // `SET LOCAL` is reverted at COMMIT. If it were `SET`, the next request to
    // borrow this connection would inherit the previous tenant's scope — a
    // cross-tenant leak that appears only under load.
    await withTenant(appClient, { organizationId: alpha.organizationId }, async (db) => {
      expect(await db.order.count()).toBeGreaterThanOrEqual(0)
    })

    const afterwards = await appClient.order.findMany()
    expect(afterwards).toEqual([])
  })

  it('lets the owner role through, which is why seeds and migrations work', async () => {
    // The asymmetry is deliberate: the owner is a superuser and bypasses RLS,
    // the application role does not. Without this, no migration could run.
    const owner = ownerClient()
    try {
      const count = await owner.order.count()
      expect(count).toBeGreaterThan(0)
    } finally {
      await owner.$disconnect()
    }
  })
})

/**
 * Phase 2 exit criterion: a tampered audit row is detected.
 */
describe.skipIf(!hasDatabase)('audit log', () => {
  let harness: TestHarness
  let appClient: PrismaClient

  beforeAll(async () => {
    harness = await createHarness()
    appClient = createPrismaClient({ databaseUrl: process.env.DATABASE_URL! })
  })

  afterAll(async () => {
    await appClient?.$disconnect()
    await harness?.close()
  })

  async function writeChain(count: number) {
    await withTenant(appClient, { organizationId: harness.organizationId }, async (db) => {
      for (let index = 0; index < count; index++) {
        await appendAudit(db, {
          organizationId: harness.organizationId,
          actorType: 'USER',
          actorId: harness.userIds.owner!,
          action: 'test.event',
          targetType: 'test',
          targetId: `target-${index}`,
          after: { index },
        })
      }
    })
  }

  it('verifies a well-formed chain', async () => {
    await writeChain(5)
    const result = await withTenant(appClient, { organizationId: harness.organizationId }, (db) =>
      verifyAuditChain(db, harness.organizationId),
    )
    expect(result.valid).toBe(true)
    expect(result.rowsChecked).toBeGreaterThanOrEqual(5)
  })

  it('detects a row whose content was altered', async () => {
    await writeChain(3)

    // Tampering requires the OWNER connection, because the application role has
    // no UPDATE grant on this table at all — which is the first line of defence.
    // The chain is the second: it makes an edit by someone who CAN write
    // arithmetically obvious.
    const owner = ownerClient()
    try {
      const victim = await owner.auditLog.findFirst({
        where: { organizationId: harness.organizationId },
        orderBy: { createdAt: 'asc' },
        skip: 1,
      })
      expect(victim).not.toBeNull()

      await owner.auditLog.update({
        where: { id: victim!.id },
        data: { action: 'test.event_but_edited' },
      })

      const result = await verifyAuditChain(owner, harness.organizationId)
      expect(result.valid).toBe(false)
      expect(result.brokenAt?.problem).toBe('hash_mismatch')
      expect(result.brokenAt?.id).toBe(victim!.id)
    } finally {
      await owner.$disconnect()
    }
  })

  it('detects a deleted row as a broken link', async () => {
    const owner = ownerClient()
    try {
      // A fresh organization, so this chain is independent of the edited one.
      const isolated = await createHarness()
      try {
        await withTenant(appClient, { organizationId: isolated.organizationId }, async (db) => {
          for (let index = 0; index < 4; index++) {
            await appendAudit(db, {
              organizationId: isolated.organizationId,
              actorType: 'SYSTEM',
              action: 'test.link',
              targetId: String(index),
            })
          }
        })

        const middle = await owner.auditLog.findFirst({
          where: { organizationId: isolated.organizationId },
          orderBy: { createdAt: 'asc' },
          skip: 1,
        })
        await owner.auditLog.delete({ where: { id: middle!.id } })

        const result = await verifyAuditChain(owner, isolated.organizationId)
        expect(result.valid).toBe(false)
        // Removing a row leaves its successor pointing at a hash that is no
        // longer the row before it.
        expect(result.brokenAt?.problem).toBe('broken_link')
      } finally {
        await isolated.close()
      }
    } finally {
      await owner.$disconnect()
    }
  })

  it('refuses UPDATE and DELETE from the application role', async () => {
    // Detection is a smoke alarm; this is the fire door.
    await withTenant(appClient, { organizationId: harness.organizationId }, async (db) => {
      await expect(
        db.$executeRaw`UPDATE audit_logs SET action = 'tampered' WHERE "organizationId" = ${harness.organizationId}`,
      ).rejects.toThrow()

      await expect(
        db.$executeRaw`DELETE FROM audit_logs WHERE "organizationId" = ${harness.organizationId}`,
      ).rejects.toThrow()
    })
  })

  it('records a write made through the API, in the same transaction', async () => {
    const scenario = await createScenario(harness, { failedWebhook: false })

    await harness.app.inject({
      method: 'PATCH',
      url: `/v1/orders/${scenario.orderId}/status`,
      headers: harness.headers,
      payload: { status: 'CONFIRMED', reason: 'manual confirmation' },
    })

    const entry = await withTenant(appClient, { organizationId: harness.organizationId }, (db) =>
      db.auditLog.findFirst({
        where: { targetId: scenario.orderId, action: 'order.status_changed' },
      }),
    )

    expect(entry).not.toBeNull()
    expect(entry!.actorType).toBe('USER')
    expect(entry!.actorId).toBe(harness.userIds.owner)
    expect(entry!.before).toMatchObject({ status: 'PAYMENT_FAILED' })
    expect(entry!.after).toMatchObject({ status: 'CONFIRMED' })
    // The request id ties the audit row to the trace and the log line.
    expect(entry!.requestId).toMatch(/^req_/)
  })

  it('rolls the audit row back when the change it records fails', async () => {
    const scenario = await createScenario(harness, { failedWebhook: false })

    const rejected = await harness.app.inject({
      method: 'PATCH',
      url: `/v1/orders/${scenario.orderId}/status`,
      headers: harness.headers,
      // Illegal transition: the guard rejects it after the handler has begun.
      payload: { status: 'DELIVERED' },
    })
    expect(rejected.statusCode).toBe(422)

    const entries = await withTenant(appClient, { organizationId: harness.organizationId }, (db) =>
      db.auditLog.findMany({ where: { targetId: scenario.orderId } }),
    )
    // An audit row that survives a rolled-back change is a lie in the ledger.
    expect(entries).toEqual([])
  })
})
