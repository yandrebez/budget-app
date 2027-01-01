import { useState } from 'react'
import { useApp } from '@/app/AppContext'
import { Modal, MoneyInput, Progress } from '@/components/ui'
import { setCarryOver } from '@/db/repo'
import type { CarryState } from '@/domain/budget/carry'

/** "Carried over" line for the income section: what is left of last period's leftover, and how much of it you have used. */
export function CarryRow({ state }: { state: CarryState }) {
  const { fmt, cycle } = useApp()
  const [editing, setEditing] = useState(false)
  const [typed, setTyped] = useState(state.amount)
  const over = state.left < 0
  return (
    <div className="item" style={{ cursor: 'default' }}>
      <div className="row between">
        <span className="title">Carried over</span>
        <span className={`amount ${over ? 'bad' : 'good'}`}>{over ? `${fmt(-state.left)} over` : `${fmt(state.left)} left`}</span>
      </div>
      <div className="row between xs muted" style={{ marginTop: 2 }}>
        <span>{fmt(state.used)} used of {fmt(state.amount)} from last period{state.typedIn ? ' (typed in)' : ''}</span>
        <button className="link xs" onClick={() => { setTyped(state.amount); setEditing(true) }}>Change</button>
      </div>
      <Progress fraction={state.amount > 0 ? state.used / state.amount : state.used > 0 ? 1 : 0} over={over} calm />
      <Modal open={editing} onClose={() => setEditing(false)} title="Carried over">
        <div className="stack">
          <p className="small muted" style={{ margin: 0 }}>
            Worked out from your spending accounts the day before this period started: <b>{fmt(state.auto)}</b>. If that isn't what you count as left over, type your own amount.
          </p>
          <label>Amount<MoneyInput value={typed} onChange={setTyped} /></label>
          <div className="row between">
            <button onClick={async () => { await setCarryOver(cycle.key, null); setEditing(false) }} disabled={!state.typedIn}>Use automatic</button>
            <span className="row">
              <button onClick={() => setEditing(false)}>Cancel</button>
              <button className="primary" onClick={async () => { await setCarryOver(cycle.key, typed); setEditing(false) }}>Save</button>
            </span>
          </div>
        </div>
      </Modal>
    </div>
  )
}
