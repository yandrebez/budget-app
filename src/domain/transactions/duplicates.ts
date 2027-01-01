import type { Transaction } from '@/types'

type Candidate = Pick<Transaction, 'date' | 'accountId' | 'moneyIn' | 'moneyOut' | 'description'> & { id?: string }

const words = (s: string): string => s.trim().toLowerCase().replace(/\s+/g, ' ')
const same = (a: Candidate, b: Candidate): boolean =>
  a.date === b.date && a.accountId === b.accountId && a.moneyIn === b.moneyIn && a.moneyOut === b.moneyOut && words(a.description) === words(b.description)

/** An existing transaction that looks exactly like this one (same day, account, amount and wording), ignoring itself. */
export function findDuplicate(txs: Transaction[], candidate: Candidate): Transaction | undefined {
  return txs.find((t) => t.id !== candidate.id && same(t, candidate))
}

/** Ids of every transaction that has an identical twin. Two sides of a transfer are in different accounts, so never match. */
export function duplicateIds(txs: Transaction[]): Set<string> {
  const seen = new Map<string, string[]>()
  for (const t of txs) {
    const key = [t.date, t.accountId, t.moneyIn, t.moneyOut, words(t.description)].join('|')
    const list = seen.get(key)
    if (list) list.push(t.id)
    else seen.set(key, [t.id])
  }
  const out = new Set<string>()
  for (const ids of seen.values()) if (ids.length > 1) ids.forEach((id) => out.add(id))
  return out
}
