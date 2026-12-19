/**
 * Organization provisioning and the immutable properties of a tenant.
 *
 * Data residency is set once, at creation, and never changes (§8.5). It pins
 * the database shard, the object store bucket, the queue, and — the one people
 * actually violate — the LLM provider region. Allowing it to be edited would
 * mean a tenant's existing data silently disagreeing with their stated
 * residency, which is a compliance incident rather than a configuration change.
 * Moving regions is a migration, not an UPDATE.
 */
import { ConflictError, InvariantViolationError, newId, systemClock, type Clock } from '@axon/core'
import { type MasterKey } from '@axon/crypto'
import { appendAudit, withoutTenantScope, type PrismaClient } from '@axon/db'

export type DataRegion = 'IN' | 'EU' | 'US'

export interface CreateOrganizationInput {
  name: string
  legalName?: string
  country?: string
  dataRegion: DataRegion
  /** The first member, who becomes ORG_OWNER. */
  ownerUserId: string
}

/** Fields that may never change after creation, with the reason. */
export const IMMUTABLE_ORGANIZATION_FIELDS: Record<string, string> = {
  dataRegion:
    'Residency pins the database shard, object store, queue, and LLM provider region. Changing it requires a migration, not an update.',
  id: 'Identifiers are permanent.',
}

export class OrganizationService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly masterKey: MasterKey,
    private readonly clock: Clock = systemClock,
  ) {}

  /**
   * Creates the tenant, its default and sandbox workspaces, its data key, and
   * the owner membership — atomically.
   *
   * Autonomy starts at L0 for every new tenant: agents run, produce
   * recommendations, and execute nothing. Autonomy is earned per category
   * (§7.2), never granted at signup.
   */
  async create(input: CreateOrganizationInput) {
    return withoutTenantScope(
      this.prisma,
      'creating a tenant, which by definition has no tenant scope yet',
      async (prisma) =>
        prisma.$transaction(async (tx) => {
          const organizationId = newId('org')

          const organization = await tx.organization.create({
            data: {
              id: organizationId,
              name: input.name,
              legalName: input.legalName ?? null,
              country: input.country ?? 'IN',
              dataRegion: input.dataRegion,
              status: 'ACTIVE',
              autonomyCeiling: 0,
            },
          })

          // The tenant's data key, wrapped by the master key. Provisioned at
          // creation so there is never a window where rows exist that the
          // crypto-shredding path cannot reach (§8.5 layer 3).
          const dataKey = this.masterKey.generateDataKey()
          await tx.tenantEncryptionKey.create({
            data: {
              organizationId,
              wrappedKey: dataKey.wrapped.ciphertext,
              masterKeyId: dataKey.wrapped.masterKeyId,
            },
          })

          for (const [name, environment] of [
            ['production', 'PRODUCTION'],
            ['sandbox', 'SANDBOX'],
          ] as const) {
            await tx.workspace.create({
              data: { id: newId('ws'), organizationId, name, environment },
            })
          }

          await tx.membership.create({
            data: {
              id: newId('usr'),
              userId: input.ownerUserId,
              organizationId,
              role: 'ORG_OWNER',
              piiAccess: true,
              acceptedAt: this.clock.now(),
            },
          })

          await tx.$executeRaw`SELECT set_config('app.organization_id', ${organizationId}, true)`
          await appendAudit(tx, {
            organizationId,
            actorType: 'USER',
            actorId: input.ownerUserId,
            action: 'organization.created',
            targetType: 'organization',
            targetId: organizationId,
            after: { name: input.name, dataRegion: input.dataRegion },
          })

          return organization
        }),
    )
  }

  /**
   * Updates the mutable parts of an organization.
   *
   * Immutable fields are rejected rather than ignored: silently dropping a
   * `dataRegion` change would leave the caller believing it took effect, and
   * that belief is exactly what produces a residency violation.
   */
  async update(organizationId: string, actorId: string, changes: Record<string, unknown>) {
    for (const field of Object.keys(changes)) {
      const reason = IMMUTABLE_ORGANIZATION_FIELDS[field]
      if (reason) {
        throw new InvariantViolationError(`organization.${field}_immutable`, reason, { field })
      }
    }

    const before = await this.prisma.organization.findUnique({ where: { id: organizationId } })
    if (!before) throw new ConflictError('Organization not found in this scope.')

    const after = await this.prisma.organization.update({
      where: { id: organizationId },
      data: {
        ...(typeof changes.name === 'string' ? { name: changes.name } : {}),
        ...(typeof changes.legalName === 'string' ? { legalName: changes.legalName } : {}),
      },
    })

    await appendAudit(this.prisma, {
      organizationId,
      actorType: 'USER',
      actorId,
      action: 'organization.updated',
      targetType: 'organization',
      targetId: organizationId,
      before: { name: before.name, legalName: before.legalName },
      after: { name: after.name, legalName: after.legalName },
    })

    return after
  }
}
