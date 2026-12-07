import { useEffect, useMemo, useRef, useState } from 'react'
import type { Transaction } from '@/types'
import { useApp } from '@/app/AppContext'
import { CycleSwitcher, Empty, Modal, MoneyInput, Page } from '@/components/ui'
import { CategorySelect } from '@/components/CategorySelect'
import { MoveMoney } from './MoveMoney'
import { db } from '@/db/db'
import { balancesByAccount } from '@/domain/balances/balances'
import { isBonusTx, sortBonuses } from '@/domain/budget/bonus'
import { patternFor } from '@/domain/transactions/categorise'
import { moveId, placeVisible } from '@/domain/transactions/order'
import { useLedger } from '@/hooks/useLedger'
import { newId, nextSeq } from '@/lib/id'
import { todayISO } from '@/lib/dates'
import { dayHeading } from '@/lib/format'

type Draft = { id?: string; date: string; accountId: string; categoryId: string; description: string; kind: 'in' | 'out'; amount: number; bonusId: string }
const ALL = '__all__'
const STORE = 'tx-account'
const KIND_LABEL = { account: 'Account', card: 'Card', savings: 'Savings', cash: 'Cash' } as const

const remember = (v: string) => { try { localStorage.setItem(STORE, v) } catch { /* optional */ } }
const recall = () => { try { return localStorage.getItem(STORE) } catch { return null } }

export function Transactions({ go }: { go: (tab: string) => void }) {
  const { cycle, fmt, settings } = useApp()
  const ledger = useLedger()
  const plans = sortBonuses(settings.bonuses ?? [])
  const [draft, setDraft] = useState<Draft | null>(null)
  const [query, setQuery] = useState('')
  const [scope, setScope] = useState<'cycle' | 'all'>('cycle')
  const [selected, setSelected] = useState<string>(() => recall() ?? '')
  const [moving, setMoving] = useState(false)
  // A row being dragged: the date it sits in and the order of that date's visible rows while you drag.
  const [drag, setDrag] = useState<{ date: string; id: string; ids: string[] } | null>(null)
  const dragRef = useRef(drag)
  dragRef.current = drag

  // Land on a real account (the first one) rather than a mixed list.
  const accounts = ledger?.accounts
  const active = accounts && accounts.length ? (selected === ALL || accounts.some((a) => a.id === selected) ? selected : accounts[0].id) : ''
  useEffect(() => { if (active && active !== selected) setSelected(active) }, [active, selected])

  const catName = useMemo(() => new Map((ledger?.categories ?? []).map((c) => [c.id, c.name])), [ledger])
  const accName = useMemo(() => new Map((accounts ?? []).map((a) => [a.id, a.name])), [accounts])
  const balances = useMemo(() => (ledger ? balancesByAccount(ledger.accounts, ledger.txs, todayISO()) : new Map<string, number>()), [ledger])

  const pick = (id: string) => { setSelected(id); remember(id) }

  const inAccount = useMemo(() => (ledger?.txs ?? []).filter((t) => active === ALL || t.accountId === active), [ledger, active])
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return inAccount.filter((t) =>
      (scope === 'all' || (t.date >= cycle.start && t.date <= cycle.end)) &&
      (!q || t.description.toLowerCase().includes(q) || (catName.get(t.categoryId ?? '') ?? '').toLowerCase().includes(q)))
  }, [inAccount, scope, cycle, query, catName])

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
  const { groups, categories } = ledger
  const acct = accounts!.find((a) => a.id === active)
  const periodIn = shown.reduce((s, t) => s + t.moneyIn, 0), periodOut = shown.reduce((s, t) => s + t.moneyOut, 0)
  const balance = active === ALL ? [...balances.values()].reduce((s, v) => s + v, 0) : balances.get(active) ?? 0

  const openNew = () => setDraft({ date: todayISO(), accountId: acct?.id ?? accounts![0]?.id ?? '', categoryId: '', description: '', kind: 'out', amount: 0, bonusId: '' })
  const openEdit = (t: Transaction) => setDraft({
    id: t.id, date: t.date, accountId: t.accountId, categoryId: t.categoryId ?? '', description: t.description,
    kind: t.moneyIn > 0 ? 'in' : 'out', amount: t.moneyIn || t.moneyOut, bonusId: t.bonusId && plans.some((p) => p.id === t.bonusId) ? t.bonusId : '',
  })

  async function save() {
    if (!draft || !draft.accountId || draft.amount <= 0) return
    const row: Transaction = {
      id: draft.id ?? newId(), date: draft.date, accountId: draft.accountId, categoryId: draft.categoryId || null,
      description: draft.description.trim(), moneyIn: draft.kind === 'in' ? draft.amount : 0, moneyOut: draft.kind === 'out' ? draft.amount : 0,
    }
    // Keep everything else on the record (statement fingerprint, transfer link), and set or clear the bonus tag.
    const prev = draft.id ? await db.transactions.get(draft.id) : undefined
    const next: Transaction = { ...(prev ?? {}), ...row }
    if (next.seq === undefined) next.seq = nextSeq()
    if (draft.bonusId) next.bonusId = draft.bonusId
    else delete next.bonusId
    await db.transactions.put(next)
    if (row.categoryId && row.description) {
      const pattern = patternFor(row.description)
      if (pattern && !(await db.rules.where('pattern').equals(pattern).first())) await db.rules.add({ id: newId(), pattern, categoryId: row.categoryId })
    }
    setDraft(null)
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
            <input className="grow" placeholder="Search" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search transactions" />
            <select style={{ width: 'auto' }} value={scope} onChange={(e) => setScope(e.target.value as 'cycle' | 'all')} aria-label="Range">
              <option value="cycle">This period</option><option value="all">All time</option>
            </select>
          </div>
          {scope === 'cycle' && <CycleSwitcher />}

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
                          <span className="xs muted">{catName.get(t.categoryId ?? '') ?? <span className="warn">Uncategorised</span>}{isBonusTx(t, ledger.bonusIds) && <> · <b>Bonus</b></>}{active === ALL ? ` · ${accName.get(t.accountId) ?? '?'}` : ''}</span>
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
      <Modal open={!!draft} onClose={() => setDraft(null)} title={draft?.id ? 'Edit transaction' : 'New transaction'}>
        {draft && (
          <div className="stack">
            <div className="grid2">
              <label>Date<input type="date" value={draft.date} onChange={(e) => setDraft({ ...draft, date: e.target.value })} /></label>
              <label>Type<select value={draft.kind} onChange={(e) => setDraft({ ...draft, kind: e.target.value as 'in' | 'out' })}><option value="out">Money out</option><option value="in">Money in</option></select></label>
            </div>
            <label>Amount ({settings.currency})<MoneyInput value={draft.amount} onChange={(amount) => setDraft({ ...draft, amount })} /></label>
            <label>Description<input value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} /></label>
            <label>Account<select value={draft.accountId} onChange={(e) => setDraft({ ...draft, accountId: e.target.value })}>{accounts!.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
            <label>Category<CategorySelect value={draft.categoryId} onChange={(categoryId) => setDraft({ ...draft, categoryId })} groups={groups} categories={categories} /></label>
            {plans.length > 0 && (
              <div className="stack" style={{ background: 'var(--bg)', borderRadius: 12, padding: 12 }}>
                <label className="row" style={{ flexDirection: 'row', color: 'var(--text)', fontSize: '1rem' }}>
                  <input type="checkbox" checked={!!draft.bonusId} onChange={(e) => setDraft({ ...draft, bonusId: e.target.checked ? plans[0].id : '' })} />
                  <span>{draft.kind === 'in' ? 'This is bonus money' : 'Paid from bonus'}</span>
                </label>
                {draft.bonusId && plans.length > 1 && (
                  <select aria-label="Which bonus" value={draft.bonusId} onChange={(e) => setDraft({ ...draft, bonusId: e.target.value })}>{plans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
                )}
                <span className="xs muted">{draft.bonusId ? 'Stays out of your salary budget, Stats and forecast, but still moves your account balance.' : 'Turn on to keep it out of your salary budget. It still moves your account balance.'}</span>
              </div>
            )}
            <div className="row between">
              {draft.id ? <button className="danger" onClick={async () => {
                const row = await db.transactions.get(draft.id!)
                if (row?.transferId && confirm('This is one side of a transfer between your accounts. Delete both sides?')) await db.transactions.filter((t) => t.transferId === row.transferId).delete()
                else await db.transactions.delete(draft.id!)
                setDraft(null)
              }}>Delete</button> : <span />}
              <span className="row"><button onClick={() => setDraft(null)}>Cancel</button><button className="primary" onClick={save} disabled={!draft.accountId || draft.amount <= 0}>Save</button></span>
            </div>
          </div>
        )}
      </Modal>
    </Page>
  )
}
