import { exportBackup, updateSettings } from '@/db/repo'

/**
 * Saves a copy of everything. Where the phone offers a share sheet it is used, so the file can go straight to Files or
 * iCloud Drive; elsewhere it downloads. Records the time only once the file has actually been handed over.
 */
export async function backupNow(): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const name = `budget-backup-${new Date().toISOString().slice(0, 10)}.json`
  const text = JSON.stringify(await exportBackup(), null, 2)
  const file = new File([text], name, { type: 'application/json' })
  let how: 'shared' | 'downloaded' = 'downloaded'
  if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: 'Budget backup' })
      how = 'shared'
    } catch (e) {
      if ((e as DOMException).name === 'AbortError') return 'cancelled'
      how = 'downloaded'
    }
  }
  if (how === 'downloaded') {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(file)
    a.download = name
    a.click()
    URL.revokeObjectURL(a.href)
  }
  await updateSettings({ lastBackup: new Date().toISOString() })
  return how
}

const SNOOZE = 'backup-snooze'
export const snoozedUntil = (): string | null => { try { return localStorage.getItem(SNOOZE) } catch { return null } }
export const snoozeBackup = (until: string) => { try { localStorage.setItem(SNOOZE, until) } catch { /* optional */ } }
