import { describe, it, expect } from 'vitest'
import { planTable, type SyncedRow } from '@/database/sync/planChanges'

const OLD = '2026-01-01T00:00:00Z'
const NEW = '2026-02-01T00:00:00Z'

type Row = SyncedRow & { lastModified: string; title?: string }
const row = (id: string, extra: Partial<Row> = {}): Row => ({ id, lastModified: OLD, ...extra })
const map = (...rows: Row[]) => new Map(rows.map(r => [r.id!, r]))
const stamp = (r: Row) => r.lastModified
const ids = (rows: Row[]) => rows.map(r => r.id).sort()

describe('planTable (incremental)', () => {
  it('writes rows missing locally or newer on the server, marked synced', () => {
    const plan = planTable({
      remote: [row('1', { lastModified: NEW }), row('2')],
      local: map(row('1', { syncStatus: 'synced' })),
      stamp,
    })
    expect(ids(plan.puts)).toEqual(['1', '2'])
    expect(plan.puts.every(r => r.syncStatus === 'synced')).toBe(true)
  })

  it('skips a row the server sends again unchanged (the 60 s overlap)', () => {
    const plan = planTable({ remote: [row('1')], local: map(row('1', { syncStatus: 'synced' })), stamp })
    expect(plan.puts).toEqual([])
  })

  it('keeps the local row when it is newer', () => {
    const plan = planTable({ remote: [row('1')], local: map(row('1', { lastModified: NEW })), stamp })
    expect(plan.puts).toEqual([])
  })

  it('never overwrites or deletes a local change not uploaded yet', () => {
    const plan = planTable({
      remote: [row('1', { lastModified: NEW }), row('2', { lastModified: NEW })],
      local: map(row('1', { syncStatus: 'pending' }), row('2', { syncStatus: 'error' }), row('3', { syncStatus: 'pending' })),
      deleted: ['3'],
      stamp,
    })
    expect(plan).toEqual({ puts: [], deletes: [] })
  })

  it('deletes the ids the server deleted, if this device has them', () => {
    const plan = planTable({
      remote: [],
      local: map(row('1', { syncStatus: 'synced' }), row('2')),
      deleted: ['1', '2', 'not-here'],
      stamp,
    })
    expect(plan.deletes.sort()).toEqual(['1', '2'])
  })

  it('keeps a row deleted and then created again under the same id', () => {
    const plan = planTable({
      remote: [row('1', { lastModified: NEW })],
      local: map(row('1', { syncStatus: 'synced' })),
      deleted: ['1'],
      stamp,
    })
    expect(plan.deletes).toEqual([])
    expect(ids(plan.puts)).toEqual(['1'])
  })

  it('does not prune rows the answer leaves out', () => {
    const plan = planTable({ remote: [], local: map(row('1', { syncStatus: 'synced' })), stamp, vanish: true })
    expect(plan.deletes).toEqual([])
  })
})

describe('planTable (full)', () => {
  it('with vanish, drops synced or status-less rows the server no longer has', () => {
    const plan = planTable({
      remote: [row('1')],
      local: map(row('1'), row('2', { syncStatus: 'synced' }), row('3'), row('4', { syncStatus: 'pending' })),
      stamp,
      full: true,
      vanish: true,
    })
    expect(plan.deletes.sort()).toEqual(['2', '3'])
  })

  it('without vanish, keeps them (progress, logs)', () => {
    const plan = planTable({ remote: [], local: map(row('1', { syncStatus: 'synced' })), stamp, full: true })
    expect(plan.deletes).toEqual([])
  })
})
