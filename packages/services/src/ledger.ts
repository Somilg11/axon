/**
 * Ledger arithmetic, defined once.
 *
 * Three services need to answer "how much was captured, and how much has gone
 * back". When each computed it separately they disagreed the moment ADJUSTMENT
 * entries appeared — a voided refund read as still-refunded through one service
 * and as restored through another. A customer statement that cannot be
 * explained is worse than the original mistake.
 */
import { tenantWhere, type PrismaClient, type TenantScope, type TransactionClient } from '@axon/db'

export interface LedgerTotals {
  capturedMinor: number
  /** Net of reversals: refunds and chargebacks out, adjustments back in. */
  refundedMinor: number
}

type Db = PrismaClient | TransactionClient

/** Sums by transaction type, as the database groups them. */
export type LedgerSums = Partial<Record<string, number>>

/**
 * The arithmetic, separated from the query.
 *
 * Pure, so the rules can be asserted directly rather than through a database
 * round trip. This is where the inconsistency lived.
 */
export function computeLedgerTotals(sums: LedgerSums): LedgerTotals {
  const sumOf = (type: string) => sums[type] ?? 0

  return {
    capturedMinor: sumOf('CAPTURE'),
    // REFUND and CHARGEBACK are stored negative so the column sums to a net
    // position; ADJUSTMENT is signed and carries reversals such as a voided
    // refund. Clamped at zero because an over-adjustment is a data problem, not
    // a negative refund — and a negative would propagate into eligibility
    // arithmetic and permit a refund larger than the capture.
    refundedMinor: Math.max(
      0,
      Math.abs(sumOf('REFUND') + sumOf('CHARGEBACK')) - sumOf('ADJUSTMENT'),
    ),
  }
}

export async function ledgerTotals(
  db: Db,
  scope: TenantScope,
  paymentId: string,
): Promise<LedgerTotals> {
  const rows = await db.transaction.groupBy({
    by: ['type'],
    where: { paymentId, ...tenantWhere(scope) },
    _sum: { amountMinor: true },
  })

  return computeLedgerTotals(
    Object.fromEntries(rows.map((row) => [row.type, row._sum.amountMinor ?? 0])),
  )
}
