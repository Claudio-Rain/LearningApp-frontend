import { isAfter, parseISO } from 'date-fns'
import type { Collection } from '../types'
import * as local from '../local'
import * as remote from '../remote'
import { removeLearningItem } from './learningItems'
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
 * Deletes a collection with everything inside it: its sub-collections and all
 * their items. Sub-collections go first, so an interruption never leaves one
 * behind without its parent.
 */
export async function removeCollection(id: string) {
  const subCollections = subCollectionsOf(id, await local.getCollections())
  for (const subId of [...subCollections, id]) {
    await removeSingleCollection(subId)
  }
}

async function removeSingleCollection(id: string) {
  // Cascade through removeLearningItem so each item also drops its progress + attempt logs.
  const items = await local.getLearningItems(id)
  for (const item of items) {
    if (item.id) await removeLearningItem(item.id)
  }

  await local.deleteCollection(id)
  if (navigator.onLine) {
    await remote.deleteCollection(id)
  }
}
