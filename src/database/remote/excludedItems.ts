import { api } from './api'
import { body, byId, withRemoteId } from './rows'
import type { ExcludedItem } from '../types'

const ROUTE = 'excludeditems'

export async function getExcludedItems(): Promise<ExcludedItem[]> {
  return (await api.get<ExcludedItem[]>(ROUTE)).map(withRemoteId)
}

export async function addExcludedItem(item: ExcludedItem): Promise<string> {
  return api.post<string>(ROUTE, body(item))
}

export async function deleteExcludedItem(remoteId: string): Promise<void> {
  await api.delete(byId(ROUTE, remoteId))
}

export async function setExcludedItem(item: ExcludedItem): Promise<void> {
  await api.put(byId(ROUTE, item.id!), body(item))
}

// Rows per request: keeps each well under the API's 4 MB request limit (an
// exclusion is ~150 bytes).
const BATCH_LIMIT = 500

/**
 * Write many exclusions in as few round trips as possible — one per 500 rows,
 * instead of one per row. This is what makes building a study set (which can
 * exclude hundreds of items at once) a second's work rather than minutes.
 *
 * Each row is keyed by the item's local id, exactly as setExcludedItem does,
 * so a re-run overwrites rather than duplicating. Each request is one server
 * transaction, all-or-nothing: if a chunk throws, none of its rows were
 * written and the caller should leave them pending for the next sync.
 */
export async function setExcludedItems(items: ExcludedItem[]): Promise<void> {
  for (let start = 0; start < items.length; start += BATCH_LIMIT) {
    const chunk = items.slice(start, start + BATCH_LIMIT).map(item => ({ ...body(item), id: item.id! }))
    await api.put(ROUTE, chunk)
  }
}
