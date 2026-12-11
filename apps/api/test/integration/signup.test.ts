import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { newId } from '@axon/core'
import { createHarness, hasDatabase, type TestHarness } from './harness.js'

describe.skipIf(!hasDatabase)('workspace registration', () => {
  let h: TestHarness
  const created: Array<{ organizationId: string; email: string }> = []
  beforeAll(async () => {
    h = await createHarness()
  })
  afterAll(async () => {
    for (const account of created) {
      await h.prisma.organization.delete({ where: { id: account.organizationId } })
      await h.prisma.user.delete({ where: { email: account.email } })
    }
    await h?.close()
  })
  it('creates an isolated L0 tenant, wrapped key, workspaces, membership, audit, and session', async () => {
    const email = `${newId('usr').toLowerCase()}@signup.test`
    const response = await h.app.inject({
      method: 'POST',
      url: '/v1/auth/register',
      payload: {
        name: 'New Owner',
        email,
        password: 'long-unique-passphrase',
        organizationName: 'New Workspace',
        dataRegion: 'IN',
      },
    })
    expect(response.statusCode).toBe(201)
    const { token, organizationId } = response.json() as { token: string; organizationId: string }
    created.push({ organizationId, email })
    expect(organizationId).not.toBe(h.organizationId)
    const organization = await h.prisma.organization.findUniqueOrThrow({
      where: { id: organizationId },
      include: { encryptionKey: true, workspaces: true, memberships: true },
    })
    expect(organization.autonomyCeiling).toBe(0)
    expect(organization.workspaces).toHaveLength(2)
    expect(organization.encryptionKey?.wrappedKey).toBeTruthy()
    expect(organization.memberships[0]?.role).toBe('ORG_OWNER')
    const me = await h.app.inject({
      method: 'GET',
      url: '/v1/auth/me',
      headers: { authorization: `Bearer ${token}` },
    })
    expect(me.statusCode).toBe(200)
    expect(me.json().organizationId).toBe(organizationId)
    const dashboard = await h.app.inject({
      method: 'GET',
      url: '/v1/dashboard',
      headers: { authorization: `Bearer ${token}` },
    })
    expect(dashboard.json().conversations).toEqual([])
    expect(
      await h.prisma.auditLog.count({ where: { organizationId, action: 'auth.registered' } }),
    ).toBe(1)
  })
  it('rejects weak passwords and attempts to choose an existing tenant or elevated autonomy', async () => {
    for (const extra of [
      { password: 'short' },
      { organizationId: h.organizationId },
      { autonomyCeiling: 4 },
    ]) {
      const response = await h.app.inject({
        method: 'POST',
        url: '/v1/auth/register',
        payload: {
          name: 'New Owner',
          email: 'invalid@signup.test',
          password: 'long-unique-passphrase',
          organizationName: 'New Workspace',
          dataRegion: 'IN',
          ...extra,
        },
      })
      expect(response.statusCode).toBe(400)
    }
  })
})
