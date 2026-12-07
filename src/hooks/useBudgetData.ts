import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '@/db/db'
import { byNewest } from '@/domain/transactions/order'

/** Live-updating reads. Each returns `undefined` until the first load. */
export const useGroups = () => useLiveQuery(() => db.groups.orderBy('order').toArray(), [])
export const useCategories = () => useLiveQuery(() => db.categories.toArray(), [])
/** Sorted by name so tabs and lists never shuffle (ids are random). */
export const useAccounts = () => useLiveQuery(async () => (await db.accounts.toArray()).sort((a, b) => a.name.localeCompare(b.name)), [])
export const useTransactions = () => useLiveQuery(async () => (await db.transactions.toArray()).sort(byNewest), [])
export const useDebts = () => useLiveQuery(() => db.debts.toArray(), [])
export const usePots = () => useLiveQuery(() => db.pots.toArray(), [])
export const useRules = () => useLiveQuery(() => db.rules.toArray(), [])
