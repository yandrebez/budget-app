import type { ISODate } from '@/types'
import { addDays } from '@/lib/dates'

/** How often to nudge, and how many entries make a backup worth nagging about. */
export const BACKUP_EVERY_DAYS = 7
export const MIN_ENTRIES = 10

/**
 * Whether to show the "back up your data" reminder. Nothing to protect yet means no nagging; after a backup it stays quiet
 * for a week; "Later" holds it off until `snoozedUntil`.
 */
export function backupDue(lastBackup: string | undefined, entries: number, today: ISODate, snoozedUntil: ISODate | null): boolean {
  if (entries < MIN_ENTRIES) return false
  if (snoozedUntil && today < snoozedUntil) return false
  if (!lastBackup) return true
  return today >= addDays(lastBackup.slice(0, 10), BACKUP_EVERY_DAYS)
}
