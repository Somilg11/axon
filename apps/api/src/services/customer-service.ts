import { ConflictError, NotFoundError, newId } from '@axon/core'
import { appendAudit, tenantWhere, type Prisma, type TenantScope } from '@axon/db'
import { createHash } from 'node:crypto'
import { requireWorkspace, type ActorRef, type ServiceContext } from './context.js'
import { toCustomer } from './serializers.js'
import { mapPage, toPage, toPrismaArgs, type PaginationParams } from '../lib/pagination.js'

export class CustomerService {
  constructor(private readonly context: ServiceContext) {}

  private get prisma() {
    return this.context.prisma
  }

  async list(
    scope: TenantScope,
    filters: { email?: string; externalRef?: string; vip?: boolean },
    page: PaginationParams,
  ) {
    const where: Prisma.CustomerWhereInput = {
      ...tenantWhere(scope),
      // Looked up by hash, never by a LIKE on the plaintext column: the hash is
      // what stays queryable once the plaintext is encrypted in Phase 2.
      ...(filters.email ? { emailHash: hashEmail(filters.email) } : {}),
      ...(filters.externalRef ? { externalRef: filters.externalRef } : {}),
      ...(filters.vip !== undefined ? { vip: filters.vip } : {}),
    }
    const rows = await this.prisma.customer.findMany({ where, ...toPrismaArgs(page) })
    return mapPage(toPage(rows, page.limit), (row) => toCustomer(row))
  }

  async getOrThrow(scope: TenantScope, customerId: string) {
    const customer = await this.prisma.customer.findFirst({
      where: { id: customerId, ...tenantWhere(scope) },
    })
    if (!customer) throw new NotFoundError('Customer', customerId)
    return customer
  }

  /**
   * Unmasking is audited, always.
   *
   * §9.3 requires that revealing unredacted customer data writes a record
   * naming the field and the actor. The audit is written BEFORE the value is
   * returned, so a crash between the two cannot produce a disclosure with no
   * record of it — the safe direction to fail in.
   */
  async detail(
    scope: TenantScope,
    customerId: string,
    options: { unmaskPii?: boolean; actor?: ActorRef; requestId?: string } = {},
  ) {
    const customer = await this.getOrThrow(scope, customerId)

    if (options.unmaskPii) {
      await appendAudit(this.prisma, {
        organizationId: scope.organizationId,
        workspaceId: customer.workspaceId,
        actorType: options.actor?.type ?? 'SYSTEM',
        actorId: options.actor?.id ?? null,
        action: 'pii.unmasked',
        targetType: 'customer',
        targetId: customer.id,
        after: { fields: ['email'], reason: 'explicit unmask request' },
        requestId: options.requestId ?? null,
      })
    }

    return toCustomer(customer, options)
  }

  async create(
    scope: TenantScope,
    input: {
      externalRef?: string
      name?: string
      email?: string
      vip?: boolean
      attributes?: Record<string, unknown>
    },
  ) {
    try {
      const customer = await this.prisma.customer.create({
        data: {
          id: newId('cus'),
          organizationId: scope.organizationId,
          workspaceId: requireWorkspace(scope),
          externalRef: input.externalRef ?? null,
          name: input.name ?? null,
          email: input.email ?? null,
          emailHash: input.email ? hashEmail(input.email) : null,
          vip: input.vip ?? false,
          attributes: (input.attributes ?? {}) as Prisma.InputJsonValue,
        },
      })
      return toCustomer(customer)
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002') {
        throw new ConflictError('A customer with that external reference already exists.', {
          externalRef: input.externalRef,
        })
      }
      throw error
    }
  }
}

/** Deterministic, so the same address always resolves to the same row. */
function hashEmail(email: string): string {
  return createHash('sha256').update(email.trim().toLowerCase()).digest('hex')
}
