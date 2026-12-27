/**
 * Squares for a set of counts, at most `limit` in total. One square stands for
 * `per` items, and any non-zero count keeps at least one square so that a rare
 * outcome never disappears next to a common one.
 */
export function cascadeSquares(counts: readonly number[], limit = 120) {
  const total = counts.reduce((sum, count) => sum + count, 0)
  const per = Math.max(1, Math.ceil(total / limit))
  return { total, per, squares: counts.map((count) => Math.ceil(count / per)) }
}

export function sharePercent(count: number, total: number) {
  return total ? Math.round((count / total) * 100) : 0
}
