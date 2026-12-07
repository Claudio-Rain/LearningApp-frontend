import type { JSONContent } from '@tiptap/vue-3'

interface Syncable {
  syncStatus?: 'pending' | 'synced' | 'error'
  remoteId?: string
}

export interface Category extends Syncable {
  id?: string
  title: string
  // Hex color for the category chip, e.g. '#1976D2'.
  color?: string
  // Material Design icon shown instead of the dot, e.g. 'mdi-heart'. Unset =
  // the dot. The heart has its own look (see utils/categoryColors.ts).
  icon?: string
  // Animated look (see utils/categoryEffects.ts), e.g. 'winter'. Unset = from
  // the icon: the heart is 'love', any other icon 'power', no icon 'none'.
  effect?: string
  // null = root category. Unused for now (every category is a root); kept on the
  // schema so nested categories become pure UI/query work with no data migration.
  parentId?: string | null
  // Position in the collections filter panel, set by dragging. Unset = never
  // placed: listed after the placed ones, oldest first.
  order?: number
  lastModified: string
  dateCreated: string
}

export interface Collection extends Syncable {
  id?: string
  title: string
  description?: string
  // null/undefined = uncategorized. A collection belongs to 0 or 1 category.
  categoryId?: string | null
  // The collection this one lives in; null/undefined = top level. Choosing a
  // collection anywhere in the app (study, widget, progress, study sets) also
  // includes its sub-collections — see utils/subCollections.ts.
  parentId?: string | null
  // Position among the collections at the same level, set by dragging in the
  // collections list. Unset = never placed: listed after the placed ones,
  // starred first then by title.
  order?: number
  starred?: boolean
  lastModified: string
  dateCreated: string
  // This collection's own items, not counting its sub-collections.
  numberOfItems: number
}

export interface LearningItem extends Syncable {
  id?: string
  collectionId: string
  // Plain text, always. Everything that isn't the rendered card reads this:
  // sorting, search, autocompletes, Claude prompts, OS notifications, dialogs.
  // For an item with a rich title it is the flattened text of `titleContent`,
  // kept in step on every write.
  title: string
  // The rich title, when the item has one. Absent means the title is just
  // `title` — most items, and every item written before rich titles existed.
  titleContent?: JSONContent
  content?: JSONContent
  // Labels on a 1-5 scale, absent until the item has been labeled. Both are
  // independent of CardProgress.strength_score, which measures how well *you*
  // know the item — these describe the card itself.
  //
  // `priority` is relative to the user's current goal ("my focus is work").
  priority?: number
  difficulty?: number
  // Where the user dragged the item to in its collection's list (ascending).
  // Absent until the user first reorders that collection; items without one
  // sort after the placed ones, by title. Fractional, so a move rewrites only
  // the moved item. See utils/itemOrder.ts.
  position?: number
  // The answer cut to 2-4 lines ("\n" between them) for the "With answer"
  // share picture, written ahead by content.mjs so sharing costs no API call.
  // Dropped whenever the content changes (editLearningItem), so it's never stale.
  shareSummary?: string | null
  dateCreated: string
  lastModified: string
}

/** The label fields alone, for partial writes that must not touch `content`. */
export type ItemLabels = Pick<LearningItem, 'priority' | 'difficulty'>

/**
 * A label write. Omit a key to leave that label as it is; pass `null` to clear
 * it back to unlabeled. `undefined` is not a value here — it means "not in this
 * patch" — which is why clearing needs its own marker.
 */
export type ItemLabelPatch = { [K in keyof ItemLabels]?: ItemLabels[K] | null }

/**
 * An in-memory edit patch for one item. `titleContent` follows the same
 * convention as the labels above: omit the key to leave it alone, pass `null`
 * to clear a rich title back to plain text. It matters that clearing has its
 * own marker — an explicit `undefined` would reach Firestore, which rejects it.
 */
export type ItemEditPatch =
  Omit<Partial<LearningItem>, keyof ItemLabelPatch | 'titleContent'> &
  ItemLabelPatch & { titleContent?: JSONContent | null }

export interface CardProgress extends Syncable {
  id?: string
  learning_item_id: string
  strength_score: number
  last_reviewed_at: string
  weighted_attempts: number
  total_attempts: number
}

export interface AttemptLog extends Syncable {
  id?: string
  learning_item_id: string
  is_correct: boolean
  ease_score: number
  created_at: string
}

export interface ExcludedItem extends Syncable {
  id?: string
  learningItemId: string
  dateCreated: string
  lastModified: string
}

export interface ContentWidgetSettings {
  contentCollectionIds: string[]
  // Seconds the widget shows an item before auto-advancing. Optional for
  // backward-compat with settings saved before this field existed.
  autoAdvanceSeconds?: number
  lastModified: string   // ISO — drives lastModified-wins reconciliation
}