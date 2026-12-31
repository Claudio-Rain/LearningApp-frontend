import type { CardProgress } from '../types'
import { latestProgressPerCard } from '@/utils/latestProgress'
import { dbPromise, CARD_PROGRESS_STORE } from './db'

export async function getCardProgress(itemId: string): Promise<CardProgress | undefined> {
  return (await getAllCardProgress()).find(progress => progress.learning_item_id === itemId)
}

/** Every card's progress, one row per card (see latestProgressPerCard). */
export async function getAllCardProgress(): Promise<CardProgress[]> {
  return latestProgressPerCard(await getCardProgressRows())
}

/** Every stored row, a card's duplicates included: for deleting a card's history whole. */
export async function getCardProgressRows(): Promise<CardProgress[]> {
  return (await dbPromise).getAll(CARD_PROGRESS_STORE)
}

export async function addCardProgress(progress: CardProgress): Promise<IDBValidKey> {
  // The card's own id, not a random one: devices that start the same card
  // apart then write the same row, and the server keeps the later review.
  return (await dbPromise).put(CARD_PROGRESS_STORE, { ...progress, id: progress.learning_item_id })
}

export async function deleteCardProgress(id: string): Promise<void> {
  await (await dbPromise).delete(CARD_PROGRESS_STORE, id)
}

export async function updateCardProgress(progress: CardProgress): Promise<void> {
  await (await dbPromise).put(CARD_PROGRESS_STORE, progress)
}