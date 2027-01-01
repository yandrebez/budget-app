import { useState } from 'react'
import { useApp } from '@/app/AppContext'
import { backupDue } from '@/domain/backup/due'
import { backupNow, snoozeBackup, snoozedUntil } from '@/features/settings/backup'
import { useTransactions } from '@/hooks/useBudgetData'
import { addDays, todayISO } from '@/lib/dates'

/** Reminder on Home: your data only lives on this phone, so it asks for a backup now and then. */
export function BackupNudge() {
  const { settings } = useApp()
  const txs = useTransactions()
  const [hidden, setHidden] = useState(false)
  const [busy, setBusy] = useState(false)
  const today = todayISO()
  if (hidden || !txs || !backupDue(settings.lastBackup, txs.length, today, snoozedUntil())) return null
  return (
    <div className="card banner" role="region" aria-label="Back up your data">
      <div className="stack">
      <b>Back up your data</b>
      <span className="small muted">Everything lives only on this phone. {settings.lastBackup ? `Your last backup was ${new Date(settings.lastBackup).toLocaleDateString(settings.locale)}.` : "You haven't made a backup yet."} Save one to Files or iCloud so a lost or reset phone can't take it with it.</span>
      <div className="row">
        <button className="primary" disabled={busy} onClick={async () => { setBusy(true); try { if ((await backupNow()) !== 'cancelled') setHidden(true) } finally { setBusy(false) } }}>Back up now</button>
        <button onClick={() => { snoozeBackup(addDays(today, 3)); setHidden(true) }}>Remind me later</button>
      </div>
      </div>
    </div>
  )
}
