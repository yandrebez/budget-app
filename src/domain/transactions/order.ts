import type { Transaction } from '@/types'

/**
 * Newest date first; on the same date, the one logged last comes first. Rows from before the logged-order number
 * existed have none, so they sit after the numbered ones and keep the order they always had (by id).
 */
export function byNewest(a: Transaction, b: Transaction): number {
  if (a.date !== b.date) return a.date < b.date ? 1 : -1
  if (a.seq !== undefined && b.seq !== undefined && a.seq !== b.seq) return b.seq - a.seq
  if ((a.seq === undefined) !== (b.seq === undefined)) return a.seq === undefined ? 1 : -1
  return a.id < b.id ? 1 : a.id > b.id ? -1 : 0
}
