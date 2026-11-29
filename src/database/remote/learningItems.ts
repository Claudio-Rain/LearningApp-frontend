import { formatISO } from 'date-fns'
import { api } from './api'
import { body, byId, withRemoteId } from './rows'
import type { JSONContent } from '@tiptap/vue-3'
import type { ItemLabelPatch, LearningItem } from '../types'

const ROUTE = 'learningitems'

export async function getLearningItems(collectionRemoteId: string): Promise<LearningItem[]> {
  const items = await api.get<LearningItem[]>(`${ROUTE}?collectionId=${encodeURIComponent(collectionRemoteId)}`)
  return items.map(withRemoteId)
}

export async function getAllLearningItems(): Promise<LearningItem[]> {
  return (await api.get<LearningItem[]>(ROUTE)).map(withRemoteId)
}

export async function addLearningItem(item: LearningItem): Promise<string> {
  return api.post<string>(ROUTE, body(item))
}

export async function deleteLearningItem(remoteId: string): Promise<void> {
  await api.delete(byId(ROUTE, remoteId))
}

export async function updateLearningItem(item: LearningItem): Promise<void> {
  await api.put(byId(ROUTE, item.remoteId!), body(item))
}

/**
 * Write both halves of a title at once. Omitting `titleContent` removes the
 * field, so an item edited back down to plain text doesn't keep a stale rich
 * title that a later pull would restore.
 */
export async function updateLearningItemTitle(
  remoteId: string,
  title: string,
  titleContent?: JSONContent,
): Promise<void> {
  await api.patch(`${byId(ROUTE, remoteId)}/title`, {
    title,
    titleContent: titleContent ?? null,
    lastModified: formatISO(new Date())
  })
}

/**
 * Write label fields on one item without sending its `content`. Bulk labeling
 * touches every item in the library, so this stays a partial write rather
 * than a whole-item `setLearningItem` round-trip. Keys absent from `patch`
 * are left alone on the server; a `null` label is an explicit clear, so a
 * later pull reports the item as unlabeled.
 */
export async function updateLearningItemLabels(
  remoteId: string,
  patch: ItemLabelPatch & { lastModified: string },
): Promise<void> {
  await api.patch(`${byId(ROUTE, remoteId)}/labels`, patch)
}

/**
 * Write list positions (see utils/itemOrder.ts) without sending content. The
 * first reorder of a collection numbers every item; the server applies them
 * all in one transaction, and fails the whole write if an id doesn't exist.
 */
export async function updateLearningItemPositions(
  writes: { id: string; position: number }[],
  lastModified: string,
): Promise<void> {
  await api.patch(`${ROUTE}/positions`, { writes, lastModified })
}

export async function setLearningItem(item: LearningItem): Promise<void> {
  await api.put(byId(ROUTE, item.id!), body(item))
}
