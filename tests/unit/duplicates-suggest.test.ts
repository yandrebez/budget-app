import { describe, expect, it } from 'vitest'
import { duplicateIds, findDuplicate } from '@/domain/transactions/duplicates'
import { recentDescriptions, topCategories } from '@/domain/transactions/suggest'
import type { Transaction } from '@/types'

const tx = (id: string, over: Partial<Transaction> = {}): Transaction => ({ id, date: '2026-12-31', accountId: 'a', categoryId: null, description: 'Spar', moneyIn: 0, moneyOut: 8400, ...over })

describe('duplicates', () => {
  it('finds an identical transaction, ignoring case and spacing', () => {
    const existing = [tx('1')]
    expect(findDuplicate(existing, { date: '2026-12-31', accountId: 'a', moneyIn: 0, moneyOut: 8400, description: '  spar ' })?.id).toBe('1')
  })
  it('does not match a different amount, day, account or wording', () => {
    const existing = [tx('1')]
    const base = { date: '2026-12-31', accountId: 'a', moneyIn: 0, moneyOut: 8400, description: 'Spar' }
    expect(findDuplicate(existing, { ...base, moneyOut: 8500 })).toBeUndefined()
    expect(findDuplicate(existing, { ...base, date: '2026-12-30' })).toBeUndefined()
    expect(findDuplicate(existing, { ...base, accountId: 'b' })).toBeUndefined()
    expect(findDuplicate(existing, { ...base, description: 'Checkers' })).toBeUndefined()
  })
  it('does not flag a transaction as a duplicate of itself', () => {
    expect(findDuplicate([tx('1')], { ...tx('1') })).toBeUndefined()
  })
  it('lists every transaction that has a twin', () => {
    const ids = duplicateIds([tx('1'), tx('2'), tx('3', { moneyOut: 100 }), tx('4', { accountId: 'b' })])
    expect([...ids].sort()).toEqual(['1', '2'])
  })
})

describe('quick-add suggestions', () => {
  const none = new Set<string>()
  it('ranks categories by how often you use them, newest first on a tie', () => {
    const txs = [tx('1', { categoryId: 'fuel' }), tx('2', { categoryId: 'food' }), tx('3', { categoryId: 'food' }), tx('4', { categoryId: 'gym' })]
    expect(topCategories(txs, 'out', none)).toEqual(['food', 'fuel', 'gym'])
  })
  it('leaves out skipped categories and the wrong direction', () => {
    const txs = [tx('1', { categoryId: 'transfer' }), tx('2', { categoryId: 'pay', moneyOut: 0, moneyIn: 5000 }), tx('3', { categoryId: 'food' })]
    expect(topCategories(txs, 'out', new Set(['transfer']))).toEqual(['food'])
    expect(topCategories(txs, 'in', none)).toEqual(['pay'])
  })
  it('gives recent different descriptions with their last category', () => {
    const txs = [tx('1', { description: 'Engen', categoryId: 'fuel' }), tx('2', { description: 'engen', categoryId: 'food' }), tx('3', { description: 'Spar', categoryId: 'food' }), tx('4', { description: '' })]
    expect(recentDescriptions(txs, 'out', none)).toEqual([{ description: 'Engen', categoryId: 'fuel' }, { description: 'Spar', categoryId: 'food' }])
  })
})
