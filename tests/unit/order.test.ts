import { describe, expect, it } from 'vitest'
import { byNewest } from '@/domain/transactions/order'
import type { Transaction } from '@/types'

const tx = (id: string, date: string, seq?: number): Transaction => ({ id, date, accountId: 'a', categoryId: null, description: id, moneyIn: 0, moneyOut: 100, ...(seq !== undefined ? { seq } : {}) })

describe('byNewest', () => {
  it('puts later dates first', () => {
    expect([tx('a', '2026-01-01'), tx('b', '2026-01-02')].sort(byNewest).map((t) => t.id)).toEqual(['b', 'a'])
  })
  it('orders the same date by when it was logged, not by id', () => {
    const rows = [tx('zzz', '2026-01-05', 1), tx('aaa', '2026-01-05', 3), tx('mmm', '2026-01-05', 2)]
    expect(rows.sort(byNewest).map((t) => t.id)).toEqual(['aaa', 'mmm', 'zzz'])
  })
  it('keeps older records without a number after the numbered ones', () => {
    const rows = [tx('old', '2026-01-05'), tx('new', '2026-01-05', 5)]
    expect(rows.sort(byNewest).map((t) => t.id)).toEqual(['new', 'old'])
  })
})

import { moveId, placeVisible } from '@/domain/transactions/order'

describe('manual reorder helpers', () => {
  it('moves an id to a new place', () => {
    expect(moveId(['a', 'b', 'c', 'd'], 'd', 1)).toEqual(['a', 'd', 'b', 'c'])
    expect(moveId(['a', 'b', 'c'], 'a', 99)).toEqual(['b', 'c', 'a'])
    expect(moveId(['a', 'b'], 'zzz', 0)).toEqual(['a', 'b'])
  })
  it('keeps hidden rows in their own slots', () => {
    // Full day: a(visible) h1(hidden) b(visible) c(visible). You drag c to the top of what you can see.
    expect(placeVisible(['a', 'h1', 'b', 'c'], ['c', 'a', 'b'])).toEqual(['c', 'h1', 'a', 'b'])
  })
})
