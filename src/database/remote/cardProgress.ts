import { api } from './api'
import { body, byId, withRemoteId } from './rows'
import type { CardProgress } from '../types'

const ROUTE = 'cardprogress'

export async function getCardProgress(itemId: string): Promise<CardProgress | undefined> {
  const rows = await api.get<CardProgress[]>(`${ROUTE}?learningItemId=${encodeURIComponent(itemId)}`)
  return rows[0] ? withRemoteId(rows[0]) : undefined
}

export async function getAllCardProgress(): Promise<CardProgress[]> {
  return (await api.get<CardProgress[]>(ROUTE)).map(withRemoteId)
}

export async function addCardProgress(progress: CardProgress): Promise<string> {
  return api.post<string>(ROUTE, body(progress))
}

export async function deleteCardProgress(remoteId: string): Promise<void> {
  await api.delete(byId(ROUTE, remoteId))
}

export async function updateCardProgress(progress: CardProgress): Promise<void> {
  await api.put(byId(ROUTE, progress.remoteId!), body(progress))
}

export async function setCardProgress(progress: CardProgress): Promise<void> {
  await api.put(byId(ROUTE, progress.id!), body(progress))
}
