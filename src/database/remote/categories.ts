import { api } from './api'
import { body, byId, withRemoteId } from './rows'
import type { Category } from '../types'

const ROUTE = 'categories'

export async function getCategories(): Promise<Category[]> {
  return (await api.get<Category[]>(ROUTE)).map(withRemoteId)
}

export async function addCategory(cat: Category): Promise<string> {
  return api.post<string>(ROUTE, body(cat))
}

export async function deleteCategory(remoteId: string): Promise<void> {
  await api.delete(byId(ROUTE, remoteId))
}

export async function updateCategory(cat: Category): Promise<void> {
  await api.put(byId(ROUTE, cat.remoteId!), body(cat))
}

export async function setCategory(cat: Category): Promise<void> {
  await api.put(byId(ROUTE, cat.id!), body(cat))
}
