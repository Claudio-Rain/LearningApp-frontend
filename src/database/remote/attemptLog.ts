import { api } from './api'
import { body, byId, withRemoteId } from './rows'
import type { AttemptLog } from '../types'

const ROUTE = 'attemptlogs'

export async function getAttemptLogs(itemId: string): Promise<AttemptLog[]> {
  const logs = await api.get<AttemptLog[]>(`${ROUTE}?learningItemId=${encodeURIComponent(itemId)}`)
  return logs.map(withRemoteId)
}

export async function getAllAttemptLogs(): Promise<AttemptLog[]> {
  return (await api.get<AttemptLog[]>(ROUTE)).map(withRemoteId)
}

export async function addAttemptLog(log: AttemptLog): Promise<string> {
  return api.post<string>(ROUTE, body(log))
}

export async function deleteAttemptLog(remoteId: string): Promise<void> {
  await api.delete(byId(ROUTE, remoteId))
}

export async function updateAttemptLog(log: AttemptLog): Promise<void> {
  await api.put(byId(ROUTE, log.remoteId!), body(log))
}

export async function setAttemptLog(log: AttemptLog): Promise<void> {
  await api.put(byId(ROUTE, log.id!), body(log))
}

/** One request; the server deletes every log of the item in one statement. */
export async function deleteAttemptLogsByItemId(itemId: string): Promise<void> {
  await api.delete(`${ROUTE}?learningItemId=${encodeURIComponent(itemId)}`)
}
