import { useMemo } from 'react'
import { useApp } from '@/app/AppContext'
import { isSpendingAccount } from '@/domain/balances/balances'
import { carryState, type CarryState } from '@/domain/budget/carry'
import { useLedger } from './useLedger'

/** The carried-over amount for the period being viewed, or null when there is nothing to show (no leftover, nothing spent from it). */
export function useCarry(): CarryState | null {
  const { cycle, settings } = useApp()
  const ledger = useLedger()
  return useMemo(() => {
    if (!ledger) return null
    const s = carryState(ledger.accounts.filter(isSpendingAccount), ledger.txs, cycle.start, cycle.end, ledger.bonusIds, settings.carryOvers?.[cycle.key])
    return s.amount > 0 || s.used !== 0 ? s : null
  }, [ledger, cycle, settings.carryOvers])
}
