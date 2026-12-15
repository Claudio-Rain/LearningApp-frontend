// What the "Share progress" picture shows, worked out from the page's data.
// Kept apart from the drawing (utils/progressImage.ts) so it can be tested.

import { format, startOfDay, subDays } from 'date-fns'
import type { AttemptLog } from '@/database/types'
import type { StrengthTier } from '@/utils/strength'
import { isoTime } from './aggregation'

export interface ProgressSnapshot {
  /** The collections the page is showing: "All collections" or their names. */
  heading: string
  /** "Dec 15, 2026" */
  date: string
  tiers: Record<StrengthTier, number>
  revisions: number
  /** Revisions in the last 7 days, today included. */
  lastWeek: number
}

interface NamedCollection {
  id?: string
  title: string
  parentId?: string | null
  categoryId?: string | null
}

/**
 * The names to show for a selection, as the picker shows it: a category whose
 * collections are all chosen goes by the category's name; sub-collections
 * (picked along with their collection) aren't named. Empty when it's everything.
 */
export function selectionNames(
  selected: readonly NamedCollection[],
  all: readonly NamedCollection[],
  categories: readonly { id?: string; title: string }[]
): string[] {
  const ids = new Set(all.map(c => c.id))
  const isTop = (c: NamedCollection) => !c.parentId || !ids.has(c.parentId)
  const chosen = new Set(selected.map(c => c.id))
  const tops = all.filter(isTop)
  const picked = tops.filter(c => chosen.has(c.id))
  if (!picked.length || picked.length === tops.length) return []

  const names: string[] = []
  const named = new Set<string | undefined>()
  for (const cat of categories) {
    const inCat = tops.filter(c => c.categoryId === cat.id)
    if (inCat.length && inCat.every(c => chosen.has(c.id))) {
      names.push(cat.title)
      inCat.forEach(c => named.add(c.id))
    }
  }
  return [...names, ...picked.filter(c => !named.has(c.id)).map(c => c.title)]
}

export function progressSnapshot(input: {
  selected: readonly NamedCollection[]
  collections: readonly NamedCollection[]
  categories: readonly { id?: string; title: string }[]
  tiers: Record<StrengthTier, number>
  logs: readonly AttemptLog[]
  today?: Date
}): ProgressSnapshot {
  const today = input.today ?? new Date()
  const names = selectionNames(input.selected, input.collections, input.categories)
  const weekStart = startOfDay(subDays(today, 6)).getTime()
  return {
    heading: names.length ? names.join(' · ') : 'All collections',
    date: format(today, 'MMM d, yyyy'),
    tiers: input.tiers,
    revisions: input.logs.length,
    lastWeek: input.logs.filter(l => isoTime(l.created_at) >= weekStart).length
  }
}
