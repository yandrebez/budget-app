import { useEffect, useMemo, useState } from 'react'
import type { Transaction } from '@/types'
import { useApp } from '@/app/AppContext'
import { Modal, MoneyInput } from '@/components/ui'
import { CategorySelect } from '@/components/CategorySelect'
import { db } from '@/db/db'
import { sortBonuses } from '@/domain/budget/bonus'
import { categorise, patternFor } from '@/domain/transactions/categorise'
import { findDuplicate } from '@/domain/transactions/duplicates'
import { recentDescriptions, topCategories } from '@/domain/transactions/suggest'
import { useRules } from '@/hooks/useBudgetData'
import { useLedger } from '@/hooks/useLedger'
import { formatDate, todayISO } from '@/lib/dates'
import { newId, nextSeq } from '@/lib/id'

export type Draft = { id?: string; date: string; accountId: string; categoryId: string; description: string; kind: 'in' | 'out'; amount: number; bonusId: string; carry: boolean }

export const newDraft = (accountId: string): Draft => ({ date: todayISO(), accountId, categoryId: '', description: '', kind: 'out', amount: 0, bonusId: '', carry: false })

export const draftFrom = (t: Transaction, validBonusIds: string[]): Draft => ({
  id: t.id, date: t.date, accountId: t.accountId, categoryId: t.categoryId ?? '', description: t.description,
  kind: t.moneyIn > 0 ? 'in' : 'out', amount: t.moneyIn || t.moneyOut, bonusId: t.bonusId && validBonusIds.includes(t.bonusId) ? t.bonusId : '', carry: !!t.carry,
})

const LAST = 'tx-last-account'
const rememberAccount = (id: string) => { try { localStorage.setItem(LAST, id) } catch { /* optional */ } }
/** The account the last transaction was logged to, if this device remembers one. */
export const lastAccount = (): string | null => { try { return localStorage.getItem(LAST) } catch { return null } }

/**
 * The add / edit form for one transaction. Used from Activity and from the quick-add button, so both behave the same.
 * Pass a draft to open it, `null` to keep it closed.
 */
export function TransactionEditor({ start, onClose, onDeleted }: {
  start: Draft | null; onClose: () => void; onDeleted?: (rows: Transaction[]) => void
}) {
  const { settings, fmt } = useApp()
  const ledger = useLedger()
  const rules = useRules()
  const plans = sortBonuses(settings.bonuses ?? [])
  const [draft, setDraft] = useState<Draft | null>(start)
  const [dupOf, setDupOf] = useState<Transaction | null>(null)
  // The category we filled in ourselves from the description, so we can change our mind as the description changes.
  const [auto, setAuto] = useState<string | null>(null)
  useEffect(() => { setDraft(start); setDupOf(null); setAuto(null) }, [start])

  const catName = useMemo(() => new Map((ledger?.categories ?? []).map((c) => [c.id, c.name])), [ledger])
  const kind = draft?.kind ?? 'out'
  const topCats = useMemo(() => (ledger ? topCategories(ledger.txs, kind, ledger.transferIds) : []), [ledger, kind])
  const recent = useMemo(() => (ledger ? recentDescriptions(ledger.txs, kind, ledger.transferIds) : []), [ledger, kind])

  if (!ledger) return null
  const { accounts, groups, categories } = ledger
  const isNew = !!draft && !draft.id
  const set = (patch: Partial<Draft>) => { setDupOf(null); setDraft((d) => (d ? { ...d, ...patch } : d)) }
  const canFill = (d: Draft) => !d.categoryId || d.categoryId === auto

  /** Typing a description fills the category from what you've done before, until you pick one yourself. */
  const describe = (description: string) => {
    if (!draft || !isNew || !canFill(draft)) return set({ description })
    const guess = categorise(description, rules ?? [])
    setAuto(guess)
    set({ description, categoryId: guess ?? '' })
  }
  const pickRecent = (description: string, categoryId: string | null) => {
    if (!draft) return
    if (canFill(draft) && categoryId) { setAuto(categoryId); set({ description, categoryId }) } else set({ description })
  }

  async function save(force = false) {
    if (!draft || !draft.accountId || draft.amount <= 0) return
    const row: Transaction = {
      id: draft.id ?? newId(), date: draft.date, accountId: draft.accountId, categoryId: draft.categoryId || null,
      description: draft.description.trim(), moneyIn: draft.kind === 'in' ? draft.amount : 0, moneyOut: draft.kind === 'out' ? draft.amount : 0,
    }
    if (!force) {
      const twin = findDuplicate(ledger!.txs, row)
      if (twin) { setDupOf(twin); return }
    }
    // Keep everything else on the record (statement fingerprint, transfer link), and set or clear the bonus tag.
    const prev = draft.id ? await db.transactions.get(draft.id) : undefined
    const next: Transaction = { ...(prev ?? {}), ...row }
    if (next.seq === undefined) next.seq = nextSeq()
    if (draft.bonusId) next.bonusId = draft.bonusId
    else delete next.bonusId
    if (draft.carry && draft.kind === 'out') next.carry = true
    else delete next.carry
    await db.transactions.put(next)
    if (row.categoryId && row.description) {
      const pattern = patternFor(row.description)
      if (pattern && !(await db.rules.where('pattern').equals(pattern).first())) await db.rules.add({ id: newId(), pattern, categoryId: row.categoryId })
    }
    rememberAccount(row.accountId)
    setDraft(null)
    onClose()
  }

  async function remove() {
    if (!draft?.id) return
    const row = await db.transactions.get(draft.id)
    let gone: Transaction[] = row ? [row] : []
    if (row?.transferId && confirm('This is one side of a transfer between your accounts. Delete both sides?')) {
      gone = await db.transactions.filter((t) => t.transferId === row.transferId).toArray()
      await db.transactions.bulkDelete(gone.map((t) => t.id))
    } else await db.transactions.delete(draft.id)
    setDraft(null)
    onClose()
    onDeleted?.(gone)
  }

  return (
    <Modal open={!!draft} onClose={onClose} title={draft?.id ? 'Edit transaction' : 'New transaction'}>
      {draft && (
        <div className="stack">
          <div className="grid2">
            <label>Amount ({settings.currency})<MoneyInput value={draft.amount} onChange={(amount) => set({ amount })} /></label>
            <label>Type<select value={draft.kind} onChange={(e) => set({ kind: e.target.value as 'in' | 'out' })}><option value="out">Money out</option><option value="in">Money in</option></select></label>
          </div>
          <label>Description<input value={draft.description} onChange={(e) => describe(e.target.value)} /></label>
          {isNew && recent.length > 0 && (
            <div className="chips" role="group" aria-label="Recent descriptions">
              {recent.map((r) => <button key={r.description} type="button" className="chip" onClick={() => pickRecent(r.description, r.categoryId)}>{r.description}</button>)}
            </div>
          )}
          <label>Category<CategorySelect value={draft.categoryId} onChange={(categoryId) => { setAuto(null); set({ categoryId }) }} groups={groups} categories={categories} /></label>
          {isNew && topCats.length > 0 && (
            <div className="chips" role="group" aria-label="Your usual categories">
              {topCats.map((id) => <button key={id} type="button" className="chip" aria-pressed={draft.categoryId === id} onClick={() => { setAuto(null); set({ categoryId: id }) }}>{catName.get(id) ?? '?'}</button>)}
            </div>
          )}
          {isNew && auto && draft.categoryId === auto && <span className="xs muted">Category suggested from what you logged before. Change it if it's wrong.</span>}
          <div className="grid2">
            <label>Date<input type="date" value={draft.date} onChange={(e) => set({ date: e.target.value })} /></label>
            <label>Account<select value={draft.accountId} onChange={(e) => set({ accountId: e.target.value })}>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
          </div>
          {plans.length > 0 && (
            <div className="stack" style={{ background: 'var(--bg)', borderRadius: 12, padding: 12 }}>
              <label className="row" style={{ flexDirection: 'row', color: 'var(--text)', fontSize: '1rem' }}>
                <input type="checkbox" checked={!!draft.bonusId} onChange={(e) => set({ bonusId: e.target.checked ? plans[0].id : '', ...(e.target.checked ? { carry: false } : {}) })} />
                <span>{draft.kind === 'in' ? 'This is bonus money' : 'Paid from bonus'}</span>
              </label>
              {draft.bonusId && plans.length > 1 && (
                <select aria-label="Which bonus" value={draft.bonusId} onChange={(e) => set({ bonusId: e.target.value })}>{plans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
              )}
              <span className="xs muted">{draft.bonusId ? 'Stays out of your salary budget, Stats and forecast, but still moves your account balance.' : 'Turn on to keep it out of your salary budget. It still moves your account balance.'}</span>
            </div>
          )}
          {draft.kind === 'out' && (
            <div className="stack" style={{ background: 'var(--bg)', borderRadius: 12, padding: 12 }}>
              <label className="row" style={{ flexDirection: 'row', color: 'var(--text)', fontSize: '1rem' }}>
                <input type="checkbox" checked={draft.carry} onChange={(e) => set({ carry: e.target.checked, ...(e.target.checked ? { bonusId: '' } : {}) })} />
                <span>Paid from carried-over money</span>
              </label>
              <span className="xs muted">{draft.carry ? 'Counts against your Carried over amount. Stays out of your salary budget, Stats and forecast, but still moves your account balance.' : 'Turn on when you spend money that was left over from last period, so it doesn\'t use up this period\'s budget.'}</span>
            </div>
          )}
          {dupOf && (
            <div role="alert" className="stack" style={{ background: 'var(--bg)', borderRadius: 12, padding: 12 }}>
              <b>Looks the same as one you already logged</b>
              <span className="xs muted">{formatDate(dupOf.date, settings.locale)} · {dupOf.description || '(no description)'} · {fmt(dupOf.moneyIn || dupOf.moneyOut)}. Save it again only if you really paid twice.</span>
            </div>
          )}
          <div className="row between">
            {draft.id ? <button className="danger" onClick={remove}>Delete</button> : <span />}
            <span className="row">
              <button onClick={onClose}>Cancel</button>
              <button className="primary" onClick={() => save(!!dupOf)} disabled={!draft.accountId || draft.amount <= 0}>{dupOf ? 'Save anyway' : 'Save'}</button>
            </span>
          </div>
        </div>
      )}
    </Modal>
  )
}
