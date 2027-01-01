import type { Transaction } from '@/types'

/** How far back the quick-add suggestions look. Enough to learn your habits, recent enough to follow changes. */
const LOOKBACK = 300

const isKind = (t: Transaction, kind: 'in' | 'out') => (kind === 'in' ? t.moneyIn > 0 : t.moneyOut > 0)

/**
 * The categories you use most for money in or out, most used first (ties go to the more recent one).
 * `txs` must be newest first. Categories in `skip` (for example Transfers) are left out.
 */
export function topCategories(txs: Transaction[], kind: 'in' | 'out', skip: Set<string>, limit = 5): string[] {
  const count = new Map<string, number>()
  for (const t of txs.slice(0, LOOKBACK)) {
    if (!t.categoryId || skip.has(t.categoryId) || !isKind(t, kind)) continue
    count.set(t.categoryId, (count.get(t.categoryId) ?? 0) + 1)
  }
  // Map keeps first-seen order, which is newest first, and sort is stable, so ties keep the newer one on top.
  return [...count].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([id]) => id)
}

export interface RecentDescription { description: string; categoryId: string | null }

/** Your latest different descriptions for money in or out, newest first, each with the category it was last given. */
export function recentDescriptions(txs: Transaction[], kind: 'in' | 'out', skip: Set<string>, limit = 6): RecentDescription[] {
  const seen = new Set<string>()
  const out: RecentDescription[] = []
  for (const t of txs.slice(0, LOOKBACK)) {
    const d = t.description.trim()
    const key = d.toLowerCase()
    if (!d || seen.has(key) || !isKind(t, kind) || (t.categoryId && skip.has(t.categoryId))) continue
    seen.add(key)
    out.push({ description: d, categoryId: t.categoryId })
    if (out.length >= limit) break
  }
  return out
}
