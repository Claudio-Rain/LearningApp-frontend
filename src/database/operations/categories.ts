import type { Category } from '../types'
import * as local from '../local'
import * as remote from '../remote'
import { editCollection } from './collections'

export async function createCategory(data: Omit<Category, 'id' | 'syncStatus'>) {
  return local.addCategory({
    ...data,
    syncStatus: 'pending'
  })
}

export async function editCategory(category: Category) {
  await local.updateCategory({ ...category, syncStatus: 'pending' })
  if (navigator.onLine) {
    await remote.setCategory(category)
    await local.updateCategory({ ...category, syncStatus: 'synced' })
  }
}

export async function removeCategory(id: string) {
  // Don't cascade: orphan the collections instead. A collection belongs to 0 or 1
  // category, so dropping its category just makes it uncategorized.
  const collections = await local.getCollections()
  for (const col of collections) {
    if (col.categoryId === id) {
      // Bump lastModified so the orphaning wins last-modified-wins reconciliation.
      await editCollection({ ...col, categoryId: null, lastModified: new Date().toISOString() })
    }
  }

  await local.deleteCategory(id)
  if (navigator.onLine) {
    await remote.deleteCategory(id)
  }
}
