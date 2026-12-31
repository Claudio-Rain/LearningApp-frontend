import type { CardProgress } from '@/database/types'

/**
 * One progress row per card: the one reviewed last.
 *
 * Two devices that first study a card without hearing from each other each
 * create a row for it. Screens used to pick between them differently ('physics'
 * was mastered in the collections list and weak in Progress), so every reader
 * goes through this.
 */
export function latestProgressPerCard(rows: readonly CardProgress[]): CardProgress[] {
  const latest = new Map<string, CardProgress>()
  for (const row of rows) {
    const kept = latest.get(row.learning_item_id)
    if (!kept || reviewedAt(row) > reviewedAt(kept)) latest.set(row.learning_item_id, row)
  }
  return [...latest.values()]
}

// Compared as times, not text: rows carry different UTC offsets.
const reviewedAt = (row: CardProgress) => Date.parse(row.last_reviewed_at) || 0
