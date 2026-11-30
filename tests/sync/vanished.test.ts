import { describe, it, expect } from 'vitest'
import { vanishedIds } from '../../src/database/sync/vanished'

describe('vanishedIds', () => {
  const local = [
    { id: 'kept', syncStatus: 'synced' },
    { id: 'deleted-remotely', syncStatus: 'synced' },
    { id: 'legacy-no-status' },
    { id: 'pending-new', syncStatus: 'pending' },
    { id: 'failed-upload', syncStatus: 'error' },
  ]

  it('drops synced and status-less records missing from remote', () => {
    expect(vanishedIds(local, new Set(['kept']))).toEqual(['deleted-remotely', 'legacy-no-status'])
  })

  it('keeps pending and error records (local changes not uploaded yet)', () => {
    const gone = vanishedIds(local, new Set())
    expect(gone).not.toContain('pending-new')
    expect(gone).not.toContain('failed-upload')
  })

  it('drops nothing when everything is still remote', () => {
    expect(vanishedIds(local, new Set(local.map(r => r.id)))).toEqual([])
  })
})
