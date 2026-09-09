import { ConflictError, NotFoundError, newId } from '@axon/core'
import { tenantWhere, type Prisma, type TenantScope } from '@axon/db'
import { createHash } from 'node:crypto'
import type { ServiceContext } from './context.js'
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

  async detail(scope: TenantScope, customerId: string, options: { unmaskPii?: boolean } = {}) {
    return toCustomer(await this.getOrThrow(scope, customerId), options)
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
          workspaceId: scope.workspaceId!,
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
