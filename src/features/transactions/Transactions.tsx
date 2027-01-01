import { useEffect, useMemo, useRef, useState } from 'react'
import type { Transaction } from '@/types'
import { useApp } from '@/app/AppContext'
import { CycleSwitcher, Empty, Page } from '@/components/ui'
import { MoveMoney } from './MoveMoney'
import { TransactionEditor, draftFrom, newDraft, type Draft } from './TransactionEditor'
import { db } from '@/db/db'
import { balancesByAccount } from '@/domain/balances/balances'
import { isBonusTx, isOffBudget, sortBonuses } from '@/domain/budget/bonus'
import { duplicateIds } from '@/domain/transactions/duplicates'
import { moveId, placeVisible } from '@/domain/transactions/order'
import { useLedger } from '@/hooks/useLedger'
import { nextSeq } from '@/lib/id'
import { parseTypedNumber, toCents } from '@/lib/money'
import { todayISO } from '@/lib/dates'
import { dayHeading } from '@/lib/format'

const ALL = '__all__'
const STORE = 'tx-account'
const KIND_LABEL = { account: 'Account', card: 'Card', savings: 'Savings', cash: 'Cash' } as const

const remember = (v: string) => { try { localStorage.setItem(STORE, v) } catch { /* optional */ } }
const recall = () => { try { return localStorage.getItem(STORE) } catch { return null } }
/** A category picked on another screen arrives in the address: #transactions?category=<id>, or "none" for uncategorised. */
const readCategory = (): string | null => new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('category')

export function Transactions({ go }: { go: (tab: string) => void }) {
  const { cycle, fmt, settings } = useApp()
  const ledger = useLedger()
  const plans = sortBonuses(settings.bonuses ?? [])
  const [draft, setDraft] = useState<Draft | null>(null)
  const [query, setQuery] = useState('')
  const [scope, setScope] = useState<'cycle' | 'all'>('cycle')
  const [selected, setSelected] = useState<string>(() => recall() ?? '')
  const [moving, setMoving] = useState(false)
  const [onlyTwins, setOnlyTwins] = useState(false)
  const [catFilter, setCatFilter] = useState<string | null>(readCategory)
  useEffect(() => {
    const on = () => setCatFilter(readCategory())
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  // Rows just deleted, kept for a few seconds so they can be put back.
  const [undo, setUndo] = useState<Transaction[] | null>(null)
  const undoTimer = useRef<number>(0)
  // A row being dragged: the date it sits in and the order of that date's visible rows while you drag.
  const [drag, setDrag] = useState<{ date: string; id: string; ids: string[] } | null>(null)
  const dragRef = useRef(drag)
  dragRef.current = drag

  // Land on a real account (the first one) rather than a mixed list.
  const accounts = ledger?.accounts
  const base = accounts && accounts.length ? (selected === ALL || accounts.some((a) => a.id === selected) ? selected : accounts[0].id) : ''
  useEffect(() => { if (base && base !== selected) setSelected(base) }, [base, selected])
  // Looking at one category shows it across every account, without changing the account tab you normally use.
  const active = catFilter && accounts && accounts.length > 1 ? ALL : base

  const catName = useMemo(() => new Map((ledger?.categories ?? []).map((c) => [c.id, c.name])), [ledger])
  const accName = useMemo(() => new Map((accounts ?? []).map((a) => [a.id, a.name])), [accounts])
  const balances = useMemo(() => (ledger ? balancesByAccount(ledger.accounts, ledger.txs, todayISO()) : new Map<string, number>()), [ledger])

  const pick = (id: string) => { setSelected(id); remember(id) }

  const inAccount = useMemo(() => (ledger?.txs ?? []).filter((t) => active === ALL || t.accountId === active), [ledger, active])
  const twins = useMemo(() => duplicateIds(ledger?.txs ?? []), [ledger])
  const twinsHere = useMemo(() => inAccount.filter((t) => twins.has(t.id)).length, [inAccount, twins])
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    // A number in the search box also matches the amount, so "84" finds R84,00.
    const typed = parseTypedNumber(q)
    const cents = typed === null ? null : toCents(Math.abs(typed))
    return inAccount.filter((t) =>
      (onlyTwins ? twins.has(t.id) : scope === 'all' || (t.date >= cycle.start && t.date <= cycle.end)) &&
      (!catFilter || (catFilter === 'none' ? !t.categoryId : t.categoryId === catFilter)) &&
      (!q || t.description.toLowerCase().includes(q) || (catName.get(t.categoryId ?? '') ?? '').toLowerCase().includes(q) || (cents !== null && (t.moneyIn === cents || t.moneyOut === cents))))
  }, [inAccount, scope, cycle, query, catName, onlyTwins, twins, catFilter])

  const days = useMemo(() => {
    const map = new Map<string, Transaction[]>()
    for (const t of shown) (map.get(t.date) ?? map.set(t.date, []).get(t.date)!).push(t)
    return [...map]
  }, [shown])

  if (!ledger) return null
  /** Save a new order for one date: every row of that day gets a fresh logged-order number, top of the list highest. */
  async function saveOrder(date: string, visibleIds: string[]) {
    const fullDay = ledger!.txs.filter((t) => t.date === date).map((t) => t.id)
    const order = placeVisible(fullDay, visibleIds)
    if (order.join() === fullDay.join()) return
    const seqs = order.map(() => nextSeq())
    await db.transaction('rw', db.transactions, async () => {
      for (let i = 0; i < order.length; i++) await db.transactions.update(order[i], { seq: seqs[order.length - 1 - i] })
    })
  }
  const startDrag = (e: React.PointerEvent, date: string, id: string, ids: string[]) => {
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    setDrag({ date, id, ids })
  }
  const moveDrag = (e: React.PointerEvent) => {
    const d = dragRef.current
    if (!d) return
    if (e.clientY < 70) window.scrollBy(0, -12)
    else if (e.clientY > window.innerHeight - 90) window.scrollBy(0, 12)
    const rows = [...document.querySelectorAll<HTMLElement>(`[data-day="${d.date}"] [data-tx]`)]
    const over = rows.find((r) => { const b = r.getBoundingClientRect(); return e.clientY >= b.top && e.clientY <= b.bottom })
    if (!over || over.dataset.tx === d.id) return
    setDrag({ ...d, ids: moveId(d.ids, d.id, d.ids.indexOf(over.dataset.tx!)) })
  }
  const endDrag = () => {
    const d = dragRef.current
    setDrag(null)
    if (d) void saveOrder(d.date, d.ids)
  }
  const nudge = (e: React.KeyboardEvent, date: string, id: string, ids: string[]) => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
    e.preventDefault()
    void saveOrder(date, moveId(ids, id, ids.indexOf(id) + (e.key === 'ArrowUp' ? -1 : 1)))
  }
  const acct = accounts!.find((a) => a.id === active)
  const periodIn = shown.reduce((s, t) => s + t.moneyIn, 0), periodOut = shown.reduce((s, t) => s + t.moneyOut, 0)
  const offTotal = catFilter ? shown.filter((t) => isOffBudget(t, ledger.bonusIds)).reduce((s, t) => s + t.moneyOut - t.moneyIn, 0) : 0
  const budgetTotal = catFilter ? shown.filter((t) => !isOffBudget(t, ledger.bonusIds)).reduce((s, t) => s + t.moneyOut - t.moneyIn, 0) : 0
  const balance = active === ALL ? [...balances.values()].reduce((s, v) => s + v, 0) : balances.get(active) ?? 0

  const openNew = () => setDraft(newDraft(acct?.id ?? accounts![0]?.id ?? ''))
  const openEdit = (t: Transaction) => setDraft(draftFrom(t, plans.map((p) => p.id)))

  /** After a delete: offer to put the rows back for a few seconds. */
  const offerUndo = (rows: Transaction[]) => {
    if (!rows.length) return
    window.clearTimeout(undoTimer.current)
    setUndo(rows)
    undoTimer.current = window.setTimeout(() => setUndo(null), 7000)
  }
  const restore = async () => {
    if (!undo) return
    window.clearTimeout(undoTimer.current)
    await db.transactions.bulkPut(undo)
    setUndo(null)
  }

  return (
    <Page title="Activity" actions={<><button onClick={() => go('import')}>Import</button><button className="primary" onClick={openNew}>+ Add</button></>}>
      {accounts!.length === 0 ? (
        <Empty><p>Add an account to start logging transactions.</p><button className="primary" onClick={() => go('settings')}>Open Settings</button></Empty>
      ) : (
        <>
          <div className="chips" role="tablist" aria-label="Account">
            {accounts!.map((a) => <button key={a.id} role="tab" aria-selected={active === a.id} className="chip" onClick={() => pick(a.id)}>{a.name}</button>)}
            {accounts!.length > 1 && <button role="tab" aria-selected={active === ALL} className="chip" onClick={() => pick(ALL)}>All accounts</button>}
          </div>

          <div className="card">
            <div className="xs muted">{active === ALL ? 'Combined balance' : `${acct ? KIND_LABEL[acct.kind ?? 'account'] : ''} balance`}</div>
            <div className={`hero num ${balance < 0 ? 'bad' : ''}`}>{fmt(balance)}</div>
            {accounts!.length > 1 && <button className="link small" style={{ float: 'right' }} onClick={() => setMoving(true)}>⇄ Move money</button>}
            <div className="row xs muted" style={{ marginTop: 8, gap: 16 }}>
              <span>In <b className="num good">{fmt(periodIn)}</b></span><span>Out <b className="num">{fmt(periodOut)}</b></span>
              <span className="faint">{scope === 'cycle' ? 'this period' : 'all time'}</span>
            </div>
          </div>

          <div className="row wrap" style={{ marginBottom: 8 }}>
            <input className="grow" placeholder="Search name or amount" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search transactions" />
            <select style={{ width: 'auto' }} value={scope} onChange={(e) => setScope(e.target.value as 'cycle' | 'all')} aria-label="Range">
              <option value="cycle">This period</option><option value="all">All time</option>
            </select>
          </div>
          {catFilter && (
            <div className="stack" style={{ marginBottom: 8 }}>
              <div className="chips">
                <button className="chip" aria-pressed onClick={() => { window.location.hash = 'transactions' }} aria-label="Show all categories again">
                  {catFilter === 'none' ? 'Uncategorised' : catName.get(catFilter) ?? 'Category'} ✕
                </button>
              </div>
              {offTotal !== 0 && <span className="xs muted">{fmt(Math.abs(budgetTotal))} counts in your budget. {fmt(Math.abs(offTotal))} was paid from bonus or carried-over money and is labelled below; it doesn't count in the budget.</span>}
            </div>
          )}
          {twinsHere > 0 && (
            <div className="chips" style={{ marginBottom: 8 }}>
              <button className="chip" aria-pressed={onlyTwins} onClick={() => setOnlyTwins((v) => !v)}>Possible duplicates ({twinsHere})</button>
            </div>
          )}
          {scope === 'cycle' && !onlyTwins && <CycleSwitcher />}

          {days.length === 0 ? <Empty>No transactions {scope === 'cycle' ? 'in this period' : 'yet'}.</Empty> : (
            days.map(([date, saved]) => {
              // While dragging, show this date in the order being previewed.
              const list = drag && drag.date === date ? drag.ids.map((id) => saved.find((t) => t.id === id)!) : saved
              const ids = saved.map((t) => t.id)
              return (
              <div key={date}>
                <div className="daydiv">{dayHeading(date, settings.locale)}</div>
                <div className="card flush" data-day={date}>
                  {list.map((t) => (
                    <div key={t.id} data-tx={t.id} className={`item row${drag?.id === t.id ? ' dragging' : ''}`}>
                      {saved.length > 1 && (
                        <button className="grip" aria-label="Drag to reorder (or use the up and down arrow keys)" title="Drag to reorder"
                          onPointerDown={(e) => startDrag(e, date, t.id, ids)} onPointerMove={moveDrag} onPointerUp={endDrag} onPointerCancel={() => setDrag(null)}
                          onKeyDown={(e) => nudge(e, date, t.id, ids)}>☰</button>
                      )}
                      <button className="txmain" onClick={() => openEdit(t)}>
                        <span className="grow" style={{ minWidth: 0 }}>
                          <span className="title" style={{ display: 'block' }}>{t.description || '(no description)'}</span>
                          <span className="xs muted">{catName.get(t.categoryId ?? '') ?? <span className="warn">Uncategorised</span>}{isBonusTx(t, ledger.bonusIds) && <> · <b>Bonus</b></>}{t.carry && <> · <b>Carry-over</b></>}{active === ALL ? ` · ${accName.get(t.accountId) ?? '?'}` : ''}</span>
                        </span>
                        <span className={`amount ${t.moneyIn > 0 ? 'good' : ''}`}>{t.moneyIn > 0 ? '+' : '−'}{fmt(t.moneyIn || t.moneyOut)}</span>
                      </button>
                    </div>
                  ))}
                </div>
              </div>
              )
            })
          )}
        </>
      )}
      <MoveMoney open={moving} onClose={() => setMoving(false)} accounts={accounts!} defaultFrom={acct?.id ?? accounts![0]?.id ?? ''} />
      <TransactionEditor start={draft} onClose={() => setDraft(null)} onDeleted={offerUndo} />
      {undo && <div className="toast" role="status"><span>{undo.length > 1 ? 'Transfer deleted' : 'Transaction deleted'}</span><button className="link" onClick={restore}>Undo</button></div>}
    </Page>
  )
}
