import { formatISO } from 'date-fns'
import type { JSONContent } from '@tiptap/vue-3'
import type { ItemLabelPatch, LearningItem } from '../types'
import { BY_COLLECTION, COLLECTIONS_STORE, dbPromise, LEARNING_ITEMS_STORE } from './db'

/** One collection's items, read through the collectionId index. */
export async function getLearningItems(collectionId: string): Promise<LearningItem[]> {
  const db = await dbPromise
  return db.getAllFromIndex(LEARNING_ITEMS_STORE, BY_COLLECTION, collectionId)
}

/** One item by id: a single keyed read, not a scan of the whole store. */
export async function getLearningItem(id: string): Promise<LearningItem | undefined> {
  const db = await dbPromise
  return db.get(LEARNING_ITEMS_STORE, id)
}

export async function getAllLearningItems(): Promise<LearningItem[]> {
  return (await dbPromise).getAll(LEARNING_ITEMS_STORE)
}

/** Several collections' items, each read through the collectionId index. */
export async function getLearningItemsIn(collectionIds: Iterable<string>): Promise<LearningItem[]> {
  const tx = (await dbPromise).transaction(LEARNING_ITEMS_STORE)
  const index = tx.store.index(BY_COLLECTION)
  const lists = await Promise.all([...collectionIds].map(id => index.getAll(id)))
  await tx.done
  return lists.flat()
}

/**
 * Which item sits in which collection, without reading any item's content:
 * only the index keys. Counts and progress need nothing more, and reading
 * every whole card (audio included) took seconds on an iPhone and held up
 * the first screen and every sync.
 */
export async function getItemRefs(): Promise<{ id: string; collectionId: string }[]> {
  const db = await dbPromise
  const tx = db.transaction([COLLECTIONS_STORE, LEARNING_ITEMS_STORE])
  const collectionIds = (await tx.objectStore(COLLECTIONS_STORE).getAllKeys()) as string[]
  const index = tx.objectStore(LEARNING_ITEMS_STORE).index(BY_COLLECTION)
  const ids = await Promise.all(collectionIds.map(c => index.getAllKeys(c)))
  await tx.done
  return collectionIds.flatMap((collectionId, i) => ids[i]!.map(id => ({ id: id as string, collectionId })))
}

export async function addLearningItem(item: LearningItem): Promise<IDBValidKey> {
  const newItem = JSON.parse(JSON.stringify({ ...item, id: crypto.randomUUID() }))
  return (await dbPromise).add(LEARNING_ITEMS_STORE, newItem)
}

export async function deleteLearningItem(id: string): Promise<void> {
  await (await dbPromise).delete(LEARNING_ITEMS_STORE, id)
}

export async function updateLearningItem(item: LearningItem): Promise<void> {
  await (await dbPromise).put(LEARNING_ITEMS_STORE, JSON.parse(JSON.stringify(item)))
}

/**
 * Write both halves of a title at once. Pass `titleContent` only for a rich
 * title; leaving it out drops the field, so the item goes back to plain text
 * rather than keeping a stale document that contradicts `title`.
 */
export async function updateLearningItemTitle(
  id: string,
  title: string,
  titleContent?: JSONContent,
): Promise<void> {
  const db = await dbPromise
  const item = await db.get(LEARNING_ITEMS_STORE, id)
  if (!item) return

  const next = { ...item, title, titleContent, lastModified: formatISO(new Date()) }
  if (!titleContent) delete next.titleContent
  await db.put(LEARNING_ITEMS_STORE, next)
}

/**
 * Merge label fields into one item, leaving `content` untouched. Every key in
 * `patch` is written as given, so the caller drops the ones it isn't setting
 * rather than passing `undefined` (which would erase an existing label).
 * A `null` label is an explicit clear: the key is removed from the record, so a
 * re-read reports the item as unlabeled rather than labeled `null`.
 * No-ops if the item is gone.
 */
export async function updateLearningItemLabels(
  id: string,
  patch: ItemLabelPatch & Partial<Pick<LearningItem, 'lastModified' | 'syncStatus'>>,
): Promise<void> {
  const db = await dbPromise
  const item = await db.get(LEARNING_ITEMS_STORE, id)
  if (!item) return

  const merged = { ...item, ...patch } as LearningItem & Record<string, unknown>
  for (const [key, value] of Object.entries(patch)) {
    if (value === null) delete merged[key]
  }
  await db.put(LEARNING_ITEMS_STORE, merged)
}

/** Set one item's list position (see utils/itemOrder.ts) without touching the rest. */
export async function updateLearningItemPosition(
  id: string,
  patch: Partial<Pick<LearningItem, 'position' | 'lastModified' | 'syncStatus'>>,
): Promise<void> {
  const db = await dbPromise
  const item = await db.get(LEARNING_ITEMS_STORE, id)
  if (!item) return
  await db.put(LEARNING_ITEMS_STORE, { ...item, ...patch })
}
