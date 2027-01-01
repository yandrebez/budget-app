import { describe, expect, it } from 'vitest'
import { backupDue } from '@/domain/backup/due'

describe('backupDue', () => {
  const today = '2027-01-10'
  it('stays quiet when there is little to protect', () => {
    expect(backupDue(undefined, 5, today, null)).toBe(false)
  })
  it('asks when you have data and never backed up', () => {
    expect(backupDue(undefined, 30, today, null)).toBe(true)
  })
  it('stays quiet for a week after a backup, then asks again', () => {
    expect(backupDue('2027-01-05T09:00:00.000Z', 30, today, null)).toBe(false)
    expect(backupDue('2027-01-03T09:00:00.000Z', 30, today, null)).toBe(true)
  })
  it('holds off while snoozed', () => {
    expect(backupDue(undefined, 30, today, '2027-01-12')).toBe(false)
    expect(backupDue(undefined, 30, '2027-01-12', '2027-01-12')).toBe(true)
  })
})
