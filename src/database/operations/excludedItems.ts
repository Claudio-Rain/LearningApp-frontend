import { formatISO } from 'date-fns'
import type { ExcludedItem } from '../types'
import * as local from '../local'
import * as remote from '../remote'

export async function createExcludedItem(learningItemId: string) {
  const now = formatISO(new Date())
  const id = await local.addExcludedItem({
    learningItemId,
    dateCreated: now,
    lastModified: now,
    syncStatus: 'pending'
  } as ExcludedItem)

  if (navigator.onLine) {
    try {
      const item = await local.getExcludedItem(String(id))
      if (item) {
        await remote.addExcludedItem(item)
        await local.updateExcludedItem({ ...item, syncStatus: 'synced' })
      }
    } catch {
      // stays as pending, syncAll will retry
    }
  }

  return id
}

/**
 * Exclude many items at once — the write path behind building a study set,
 * which excludes everything the set filtered out.
 *
 * Local-first and deliberately so: the rows land in one IndexedDB transaction
 * and the function returns, so the set is usable immediately. The remote push
 * is batched (one round trip per 500) and its failure is not the caller's
 * problem — anything unsent stays `pending` and the next sync drains it.
 *
 * Ids already excluded are skipped, so re-running a set is not a duplicate.
 */
export async function createExcludedItems(learningItemIds: string[]): Promise<ExcludedItem[]> {
  const existing = await local.getAllExcludedItems()
  const alreadyExcluded = new Set(existing.map(i => i.learningItemId))
  const toAdd = [...new Set(learningItemIds)].filter(id => id && !alreadyExcluded.has(id))
  if (toAdd.length === 0) return []

  const now = formatISO(new Date())
  const rows = await local.addExcludedItems(
    toAdd.map(learningItemId => ({
      learningItemId,
      dateCreated: now,
      lastModified: now,
      syncStatus: 'pending'
    }) as ExcludedItem)
  )

  if (navigator.onLine) {
    try {
      await remote.setExcludedItems(rows)
      await local.updateExcludedItems(rows.map(r => ({ ...r, syncStatus: 'synced' as const })))
    } catch {
      // Stays pending; syncExcludedItems() retries.
    }
  }

  return rows
}

/** Remove many exclusions at once. Mirrors createExcludedItems. */
export async function removeExcludedItems(ids: string[]): Promise<void> {
  for (const id of ids) {
    await local.deleteExcludedItem(id)
  }
  if (navigator.onLine) {
    await Promise.allSettled(ids.map(id => remote.deleteExcludedItem(id)))
  }
}

export async function removeExcludedItem(id: string) {
  await local.deleteExcludedItem(id)
  if (navigator.onLine) {
    await remote.deleteExcludedItem(id)
  }
}
