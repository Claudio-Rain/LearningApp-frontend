import { isAfter, parseISO } from 'date-fns'

export interface SyncedRow {
  id?: string
  syncStatus?: 'pending' | 'synced' | 'error'
}

export interface TablePlan<T> {
  puts: T[]
  deletes: string[]
}

/** A change made on this device and not uploaded yet: a pull never touches it. */
export const unsent = (row?: SyncedRow) => row?.syncStatus === 'pending' || row?.syncStatus === 'error'

/**
 * Decide what one table's share of a /sync/changes answer writes locally,
 * without touching the database, so every table can be applied in one
 * IndexedDB transaction.
 *
 * - `remote`: the rows the server sent (changed since the cursor, or all of
 *   them on a full sync).
 * - `local`: this device's copy of at least those rows and of `deleted`, by id;
 *   on a full sync with `vanish`, the whole store.
 * - `deleted`: ids the server deleted since the cursor.
 * - `stamp`: the field last-write-wins compares (lastModified, …).
 * - `vanish`: on a full sync, synced local rows the server no longer has are
 *   gone. Off for progress and logs, which the old pulls never pruned either.
 *
 * Rules (docs/sync-deletion-cases.md):
 * - Rows with a local change not uploaded yet (`pending` / `error`) are never
 *   overwritten or deleted; the push that follows sends them up.
 * - A remote row newer than the local one, or missing locally, is written.
 * - A row in both `deleted` and `remote` was deleted and created again: kept.
 */
export function planTable<T extends SyncedRow>(opts: {
  remote: T[]
  local: ReadonlyMap<string, T>
  deleted?: readonly string[]
  stamp: (row: T) => string | undefined
  full?: boolean
  vanish?: boolean
}): TablePlan<T> {
  const { remote, local, deleted = [], stamp, full = false, vanish = false } = opts
  const puts: T[] = []
  const deletes = new Set<string>()
  const remoteIds = new Set<string>()

  for (const row of remote) {
    if (!row.id) continue
    remoteIds.add(row.id)
    const mine = local.get(row.id)
    if (unsent(mine)) continue
    if (!mine || newer(stamp(row), stamp(mine))) puts.push({ ...row, syncStatus: 'synced' })
  }

  const drop = (id: string) => {
    if (remoteIds.has(id)) return
    const mine = local.get(id)
    if (mine && !unsent(mine)) deletes.add(id)
  }
  for (const id of deleted) drop(id)
  if (full && vanish) for (const id of local.keys()) drop(id)

  return { puts, deletes: [...deletes] }
}

function newer(remoteStamp: string | undefined, localStamp: string | undefined): boolean {
  if (!remoteStamp) return false
  if (!localStamp) return true
  return isAfter(parseISO(remoteStamp), parseISO(localStamp))
}
