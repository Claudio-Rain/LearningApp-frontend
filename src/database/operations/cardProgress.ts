import type { CardProgress } from '../types'
import * as local from '../local'
import * as remote from '../remote'

export async function createCardProgress(data: Omit<CardProgress, 'id' | 'syncStatus'>) {
  return local.addCardProgress({
    ...data,
    syncStatus: 'pending'
  })
}

export async function updateCardProgress(progress: CardProgress) {
  await local.updateCardProgress({ ...progress, syncStatus: 'pending' })
  if (navigator.onLine) {
    await remote.setCardProgress(progress)
    // Only if it's still this version: a rating given while this one was on
    // its way up was being overwritten by it.
    await local.markRowsSynced({ cardProgress: [progress] })
  }
}

export async function deleteCardProgress(id: string) {
  await local.deleteCardProgress(id)
  if (navigator.onLine) {
    await remote.deleteCardProgress(id)
  }
}