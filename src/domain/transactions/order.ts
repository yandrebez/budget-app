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

/**
 * Put the rows you can see on one date into a new order, leaving any rows you can't see (another account, a search)
 * in their own slots. Both lists are ids, top of the screen first. Returns the whole day's order.
 */
export function placeVisible(fullDay: string[], visibleNewOrder: string[]): string[] {
  const shown = new Set(visibleNewOrder)
  let next = 0
  return fullDay.map((id) => (shown.has(id) ? visibleNewOrder[next++] : id))
}

/** Move one id to sit at `to` in a list (clamped). Returns a new list. */
export function moveId(ids: string[], id: string, to: number): string[] {
  const from = ids.indexOf(id)
  if (from < 0) return ids
  const out = ids.filter((x) => x !== id)
  out.splice(Math.max(0, Math.min(out.length, to)), 0, id)
  return out
}
