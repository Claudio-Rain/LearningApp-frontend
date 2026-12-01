import { isAfter, parseISO } from 'date-fns'
import type { Collection } from '../types'
import * as local from '../local'
import * as remote from '../remote'
import { subCollectionsOf } from '../../utils/subCollections'
import { vanishedIds } from '../sync/vanished'

export async function pullCollections() {
  try {
    const remoteCollections = await remote.getCollections()
    const localCollections = await local.getCollections()
    const localMap = new Map(localCollections.map(c => [c.id, c]))

    for (const remoteCol of remoteCollections) {
      const localCol = localMap.get(remoteCol.remoteId || remoteCol.id)

      if (localCol?.syncStatus === 'pending') {
        continue
      }

      // Last-write-wins: remote overwrites local only if it's newer (or local doesn't exist yet)
      if (!localCol || isAfter(parseISO(remoteCol.lastModified), parseISO(localCol.lastModified))) {
        await local.updateCollection({ ...remoteCol, id: remoteCol.remoteId || remoteCol.id })
      }
    }

    // Collections deleted on the server (from another device or directly in the
    // database) leave the local cache too, with their synced items.
    const gone = vanishedIds(localCollections, new Set(remoteCollections.map(c => c.remoteId || c.id)))
    if (gone.length) {
      const goneSet = new Set(gone)
      const orphans = vanishedIds(
        (await local.getAllLearningItems()).filter(i => goneSet.has(i.collectionId)),
        new Set(),
      )
      for (const id of orphans) await local.deleteLearningItem(id)
      for (const id of gone) await local.deleteCollection(id)
    }
  } catch (err) {
    console.error('Failed to pull collections:', err)
  }
}

export async function createCollection(data: Omit<Collection, 'id' | 'syncStatus'>) {
  const id = await local.addCollection({
    ...data,
    syncStatus: 'pending'
  }) as string

  if (navigator.onLine) {
    const col: Collection = { ...data, id, syncStatus: 'synced' }
    try {
      await remote.setCollection(col)
      await local.updateCollection(col)
    } catch (err) {
      console.error('Failed to push new collection to remote:', err)
    }
  }

  return id
}

export async function editCollection(collection: Collection) {
  await local.updateCollection({ ...collection, syncStatus: 'pending' })
  if (navigator.onLine) {
    await remote.setCollection(collection)
    await local.updateCollection({ ...collection, syncStatus: 'synced' })
  }
}

/**
 * Deletes a collection with everything inside it: its sub-collections, their
 * items and the items' study history. The server does the whole cascade in one
 * call and one transaction; only once it has succeeded is the local cache
 * cleared, so a failure leaves everything as it was. Throws on failure.
 */
export async function removeCollection(id: string, onProgress?: (done: number, total: number) => void) {
  await remote.deleteCollection(id)

  const subCollections = subCollectionsOf(id, await local.getCollections())
  const excluded = await local.getAllExcludedItems()
  // Sub-collections first, so an interruption never leaves one without its parent.
  const cols = [...subCollections, id]
  const itemsByCol = await Promise.all(cols.map(c => local.getLearningItems(c)))
  const total = itemsByCol.reduce((n, items) => n + items.length, 0)
  let done = 0
  onProgress?.(0, total)
  for (const [k, colId] of cols.entries()) {
    for (const item of itemsByCol[k] ?? []) {
      onProgress?.(++done, total)
      if (item.id) await dropLocalItem(item.id, excluded)
    }
    await local.deleteCollection(colId)
  }
}

/** An item and its study history, from this device only (the server already dropped them). */
async function dropLocalItem(id: string, excluded: { id?: string; learningItemId: string }[]) {
  const progress = await local.getCardProgress(id)
  if (progress?.id) await local.deleteCardProgress(progress.id)
  await local.deleteAttemptLogsByItemId(id)
  for (const e of excluded) if (e.learningItemId === id && e.id) await local.deleteExcludedItem(e.id)
  await local.deleteLearningItem(id)
}
