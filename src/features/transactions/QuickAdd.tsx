import { useState } from 'react'
import { useLedger } from '@/hooks/useLedger'
import { TransactionEditor, lastAccount, newDraft, type Draft } from './TransactionEditor'

/** The round "+" button that floats over every screen and opens the new-transaction form on the account you used last. */
export function QuickAdd() {
  const ledger = useLedger()
  const [start, setStart] = useState<Draft | null>(null)
  if (!ledger || ledger.accounts.length === 0) return null
  const open = () => {
    const last = lastAccount()
    setStart(newDraft(ledger.accounts.some((a) => a.id === last) ? last! : ledger.accounts[0].id))
  }
  return (
    <>
      <button className="fab" aria-label="Add a transaction" title="Add a transaction" onClick={open}>+</button>
      <TransactionEditor start={start} onClose={() => setStart(null)} />
    </>
  )
}
