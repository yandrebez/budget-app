import { describe, expect, it } from 'vitest'
import { autoCarry, carryState } from '@/domain/budget/carry'
import { isOffBudget, salaryOnly } from '@/domain/budget/bonus'
import { periodFlow } from '@/domain/balances/balances'
import type { Account, Transaction } from '@/types'

const acct = (id: string, openingBalance = 0): Account => ({ id, name: id, openingBalance })
const tx = (id: string, date: string, out: number, over: Partial<Transaction> = {}, accountId = 'a'): Transaction =>
  ({ id, date, accountId, categoryId: null, description: id, moneyIn: 0, moneyOut: out, ...over })
const pay = (id: string, date: string, amount: number): Transaction => ({ ...tx(id, date, 0), moneyIn: amount })
const none = new Set<string>()

describe('carried over', () => {
  it('is the balance the day before the period starts', () => {
    const txs = [pay('p', '2026-11-25', 10000), tx('s', '2026-12-10', 9700), tx('later', '2026-12-28', 500)]
    // Period starts 2026-12-24: 10000 − 9700 = 300 was left; the 28th is after the start and not counted.
    expect(autoCarry([acct('a')], txs, '2026-12-24', none)).toBe(300)
  })
  it('counts the account opening balance', () => {
    expect(autoCarry([acct('a', 5000)], [tx('s', '2026-12-10', 1000)], '2026-12-24', none)).toBe(4000)
  })
  it('is never below zero', () => {
    expect(autoCarry([acct('a')], [tx('s', '2026-12-10', 1000)], '2026-12-24', none)).toBe(0)
  })
  it('leaves out bonus money still sitting in the accounts', () => {
    const txs = [pay('pay', '2026-11-25', 1000), { ...pay('bonus', '2026-12-01', 5000), bonusId: 'b1' }]
    expect(autoCarry([acct('a')], txs, '2026-12-24', new Set(['b1']))).toBe(1000)
  })
  it('only looks at spending accounts you pass in', () => {
    const txs = [pay('p1', '2026-11-25', 300), pay('p2', '2026-11-25', 9999)]
    txs[1] = { ...txs[1], accountId: 'savings' }
    expect(autoCarry([acct('a')], txs, '2026-12-24', none)).toBe(300)
  })
})

describe('using carried-over money', () => {
  const base = [pay('p', '2026-11-25', 10000), tx('s', '2026-12-10', 9700)]
  it('deducts what you tag as paid from it, within the period only', () => {
    const txs = [...base, tx('fuel', '2026-12-26', 120, { carry: true }), tx('old', '2026-12-01', 50, { carry: true })]
    const s = carryState([acct('a')], txs, '2026-12-24', '2027-01-23', none, undefined)
    expect(s).toMatchObject({ amount: 300 - 50, auto: 300 - 50, used: 120, left: 130 })
  })
  it('uses the amount you typed in instead of the automatic one', () => {
    const s = carryState([acct('a')], [...base, tx('fuel', '2026-12-26', 120, { carry: true })], '2026-12-24', '2027-01-23', none, 1000)
    expect(s).toMatchObject({ amount: 1000, typedIn: true, used: 120, left: 880 })
  })
  it('goes negative when you spend more than was carried over', () => {
    const s = carryState([acct('a')], [...base, tx('big', '2026-12-26', 500, { carry: true })], '2026-12-24', '2027-01-23', none, undefined)
    expect(s.left).toBe(-200)
  })
  it('refunds put money back', () => {
    const refund = { ...tx('r', '2026-12-27', 0, { carry: true }), moneyIn: 20 }
    const s = carryState([acct('a')], [...base, tx('fuel', '2026-12-26', 120, { carry: true }), refund], '2026-12-24', '2027-01-23', none, undefined)
    expect(s.used).toBe(100)
  })
})

describe('kept off the salary budget', () => {
  it('salaryOnly drops carry-tagged payments, even with no bonus plans', () => {
    const txs = [tx('a', '2026-12-26', 100), tx('b', '2026-12-26', 100, { carry: true })]
    expect(salaryOnly(txs, none).map((t) => t.id)).toEqual(['a'])
    expect(isOffBudget(txs[1], none)).toBe(true)
  })
  it('the balance still moves, but the month in/out does not', () => {
    const txs = [pay('p', '2026-12-25', 10000), tx('a', '2026-12-26', 100), tx('b', '2026-12-26', 400, { carry: true })]
    const f = periodFlow([acct('a')], txs, '2026-12-24', '2027-01-23', none, (t) => isOffBudget(t, none))
    expect(f.moneyOut).toBe(100)
    expect(f.closing).toBe(9500)
  })
})
