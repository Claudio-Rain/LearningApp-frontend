import type { Category } from '../types'
import { dbPromise, CATEGORIES_STORE } from './db'

// In the order the user dragged them to, so every list of categories in the
// app agrees; never-placed ones after, oldest first.
const byOrder = (a: Category, b: Category) =>
  (a.order ?? Infinity) - (b.order ?? Infinity) || a.dateCreated.localeCompare(b.dateCreated)

export async function getCategories(): Promise<Category[]> {
  return (await (await dbPromise).getAll(CATEGORIES_STORE)).sort(byOrder)
}

export async function addCategory(category: Category): Promise<IDBValidKey> {
  const newCategory = { ...category, id: crypto.randomUUID() }
  return (await dbPromise).add(CATEGORIES_STORE, newCategory)
}

export async function deleteCategory(id: string): Promise<void> {
  await (await dbPromise).delete(CATEGORIES_STORE, id)
}

export async function updateCategory(category: Category): Promise<void> {
  await (await dbPromise).put(CATEGORIES_STORE, category)
}
