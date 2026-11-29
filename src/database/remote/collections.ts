import { api } from './api'
import { body, byId, withRemoteId } from './rows'
import type { Collection } from '../types'

const ROUTE = 'collections'

export async function getCollections(): Promise<Collection[]> {
  return (await api.get<Collection[]>(ROUTE)).map(withRemoteId)
}

export async function addCollection(col: Collection): Promise<string> {
  return api.post<string>(ROUTE, body(col))
}

export async function deleteCollection(remoteId: string): Promise<void> {
  await api.delete(byId(ROUTE, remoteId))
}

export async function updateCollection(col: Collection): Promise<void> {
  await api.put(byId(ROUTE, col.remoteId!), body(col))
}

export async function setCollection(col: Collection): Promise<void> {
  await api.put(byId(ROUTE, col.id!), body(col))
}
