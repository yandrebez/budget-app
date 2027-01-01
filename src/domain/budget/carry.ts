import type { Account, ISODate, Transaction } from '@/types'
import { bonusMoney } from './bonus'

/**
 * Money left over from before a period: what your spending accounts held the day before it started, less any bonus money
 * still in there (that has its own place). Never below zero, and it follows on by itself: whatever you don't spend this
 * period is in the balance when the next one starts.
 */
export function autoCarry(spending: Account[], txs: Transaction[], start: ISODate, bonusIds: Set<string>): number {
  const ids = new Set(spending.map((a) => a.id))
  const before = txs.filter((t) => ids.has(t.accountId) && t.date < start)
  const balance = spending.reduce((s, a) => s + a.openingBalance, 0) + before.reduce((s, t) => s + t.moneyIn - t.moneyOut, 0)
  return Math.max(0, balance - bonusMoney(before, bonusIds))
}

export interface CarryState {
  /** What counts as carried over for the period: the amount you typed in, or the automatic one. */
  amount: number
  auto: number
  typedIn: boolean
  /** Spent from it in the period, net of refunds. */
  used: number
  /** amount − used. Negative means you spent more than was carried over. */
  left: number
}

export function carryState(spending: Account[], txs: Transaction[], start: ISODate, end: ISODate, bonusIds: Set<string>, typed: number | undefined): CarryState {
  const auto = autoCarry(spending, txs, start, bonusIds)
  const amount = typed ?? auto
  const used = txs.filter((t) => t.carry && t.date >= start && t.date <= end).reduce((s, t) => s + t.moneyOut - t.moneyIn, 0)
  return { amount, auto, typedIn: typed !== undefined, used, left: amount - used }
}
