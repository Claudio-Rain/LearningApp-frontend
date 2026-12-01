import type { Category } from '@/database/types'
import { LOVED_ICON } from './categoryColors'

/**
 * How a category's row lights up in the filter panel: a wash of its color
 * fading out to the right. One rhythm for the whole panel keeps it calm:
 * 'wave' rows brighten one after another, like a slow wave running down the
 * list. The CSS is in CollectionFilterBar.vue. 'love' is its own thing (below).
 */
export interface CategoryEffect {
  id: string
  /** For screen readers only; the picker shows each look, not its name. */
  label: string
}

export const CATEGORY_EFFECTS: CategoryEffect[] = [
  { id: 'none', label: 'Off' },
  { id: 'steady', label: 'Still' },
  { id: 'wave', label: 'Wave' },
  { id: 'love', label: 'Love' }
]

const BY_ID = new Map(CATEGORY_EFFECTS.map(e => [e.id, e]))

// Looks offered before, stored on some categories: the moving ones are waves now.
const RENAMED: Record<string, string> = { pulse: 'wave', breathe: 'wave', flicker: 'wave', flare: 'wave', beat: 'love' }

/**
 * 'love' is the partner's look, and the one exception to "calm": a beating,
 * glowing heart with two twinkling sparkles, a pink frost sweeping across the
 * name, and a rosy row. Everywhere the category shows, not just the panel.
 */
export const isLoveLook = (category: Pick<Category, 'icon' | 'effect'> | undefined) => effectOf(category).id === 'love'

/** The class for a category's name: the pink frost for the love look, else none. */
export const categoryNameClass = (category: Pick<Category, 'icon' | 'effect'> | undefined) =>
  isLoveLook(category) ? 'cat-name--loved' : undefined

/**
 * The category's look: the one picked, else the heart beats, any other icon
 * joins the wave, and a plain dot stays dark.
 */
export const effectOf = (category: Pick<Category, 'icon' | 'effect'> | undefined): CategoryEffect => {
  const id = category?.effect && (RENAMED[category.effect] ?? category.effect)
  const picked = id && BY_ID.get(id)
  if (picked) return picked
  if (category?.icon === LOVED_ICON) return BY_ID.get('love')!
  return BY_ID.get(category?.icon ? 'wave' : 'none')!
}
