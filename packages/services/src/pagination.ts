/**
 * Cursor pagination (§21).
 *
 * Offset pagination is wrong here for two reasons, not one: it scans O(offset)
 * rows on every page, and — worse — it silently skips or duplicates records
 * when rows are inserted while a client is paging. Support queues are written
 * to constantly, so page 2 of an offset query routinely omits a ticket.
 *
 * The cursor is the row id. AXON ids are ULIDs, so they sort by creation time,
 * which makes `id` a stable, unique, index-friendly sort key — no compound
 * (timestamp, id) cursor needed, and no ties to break.
 */
import { ValidationError, isValidId } from '@axon/core'

export interface PaginationParams {
  cursor?: string
  limit: number
}

export interface PrismaPageArgs {
  take: number
  skip?: number
  cursor?: { id: string }
  orderBy: { id: 'desc' }
}

/**
 * Fetches limit+1 rows: the extra row is how `hasMore` is known without a
 * second COUNT query, which on a large partitioned table costs more than the
 * page itself.
 */
export function toPrismaArgs(params: PaginationParams): PrismaPageArgs {
  const base: PrismaPageArgs = { take: params.limit + 1, orderBy: { id: 'desc' } }
  if (!params.cursor) return base

  const decoded = decodeCursor(params.cursor)
  // `skip: 1` steps past the cursor row itself, which Prisma includes.
  return { ...base, cursor: { id: decoded }, skip: 1 }
}

export interface Page<T> {
  data: T[]
  pageInfo: { nextCursor: string | null; hasMore: boolean }
}

export function toPage<T extends { id: string }>(rows: T[], limit: number): Page<T> {
  const hasMore = rows.length > limit
  const data = hasMore ? rows.slice(0, limit) : rows
  const last = data.at(-1)
  return {
    data,
    pageInfo: {
      hasMore,
      nextCursor: hasMore && last ? encodeCursor(last.id) : null,
    },
  }
}

/**
 * Cursors are opaque by contract. Base64 is not security — it signals to
 * clients that the value is not to be constructed or parsed, so its internal
 * shape stays free to change (to a compound key, say) without breaking them.
 */
export function encodeCursor(id: string): string {
  return Buffer.from(id, 'utf8').toString('base64url')
}

export function decodeCursor(cursor: string): string {
  const decoded = Buffer.from(cursor, 'base64url').toString('utf8')
  // Validated as a real AXON id, not merely "decoded to something". base64url
  // decoding is total — it turns arbitrary text into bytes without complaint —
  // so an unvalidated cursor reaches Prisma as a nonexistent id and the query
  // quietly returns the first page again. A client paging through a queue would
  // loop forever on page one and never know.
  if (!isValidId(decoded)) {
    throw new ValidationError('Malformed pagination cursor.', undefined, { cursor })
  }
  return decoded
}

/** Maps a page of database rows through a serializer. */
export function mapPage<T extends { id: string }, U>(page: Page<T>, map: (row: T) => U) {
  return { data: page.data.map(map), pageInfo: page.pageInfo }
}
