import { parseISO } from 'date-fns'
import { strengthTier, STRENGTH_TIERS, type StrengthTier } from '@/utils/strength'
import type { CardProgress, LearningItem } from '@/database/types'
import type { StudyItem } from './types'

/** A card counts as new until its first rating, whether or not a progress row exists. */
export const isNewProgress = (progress?: CardProgress | null): boolean =>
  !progress || progress.total_attempts === 0

const reviewedAt = (item: StudyItem): number =>
  item.progress?.last_reviewed_at ? parseISO(item.progress.last_reviewed_at).getTime() : Number.MAX_VALUE

/**
 * Order cards for a session: never-rated cards first, then weakest first, then
 * least recently reviewed, then in the collection's own order (basics before
 * exam questions), then alphabetically so the order is stable.
 */
export const compareStudyItems = (a: StudyItem, b: StudyItem): number => {
  const aIsNew = isNewProgress(a.progress)
  const bIsNew = isNewProgress(b.progress)
  if (aIsNew !== bIsNew) return aIsNew ? -1 : 1

  const aStrength = a.progress?.strength_score ?? 0
  const bStrength = b.progress?.strength_score ?? 0
  if (aStrength !== bStrength) return aStrength - bStrength

  const aReviewed = reviewedAt(a)
  const bReviewed = reviewedAt(b)
  if (aReviewed !== bReviewed) return aReviewed - bReviewed

  // Untouched cards tie on everything above; alphabetical order alone put
  // "امتحانی" (Exam) first in bilingual collections.
  const aPos = a.position ?? Number.MAX_VALUE
  const bPos = b.position ?? Number.MAX_VALUE
  if (aPos !== bPos) return aPos - bPos

  return a.title.localeCompare(b.title)
}

/** The tier a card's progress puts it in; never-rated cards are 'new'. */
export const progressTier = (progress?: CardProgress | null): StrengthTier =>
  strengthTier(isNewProgress(progress) ? null : progress!.strength_score)

/** Attach each item's progress and sort the result into study order. */
export const buildStudyQueue = (
  items: LearningItem[],
  progressMap: Map<string, CardProgress>
): StudyItem[] =>
  items
    .map(item => ({ ...item, progress: progressMap.get(item.id!) }))
    .sort(compareStudyItems)

/**
 * The queue for another round after its last card: back in study order with the
 * ratings just given. The card just seen never opens the new round, so going
 * past the end always shows a different card. While the session is focused on
 * some cards, `inFocus` says which: the rule then applies among those.
 */
export const nextRound = (
  queue: StudyItem[],
  progressMap: Map<string, CardProgress>,
  lastSeenId?: string,
  inFocus: (item: StudyItem) => boolean = () => true
): StudyItem[] => {
  const sorted = buildStudyQueue(queue, progressMap)
  const [first, second] = sorted.filter(inFocus)
  if (!first || !second || first.id !== lastSeenId) return sorted
  return sorted.flatMap(item => (item === first ? [] : item === second ? [second, first] : [item]))
}

/**
 * Put a freshly built queue back in the order a saved session had, so a reload
 * lands on the same card with the same cards after it. Cards that are gone are
 * skipped; cards the saved order didn't know keep their study order at the end.
 * Returns null when the saved current card no longer exists.
 */
export const resumeOrder = <T extends { id?: string }>(
  queue: T[],
  savedIds: string[],
  savedCurrentId: string
): { queue: T[]; index: number } | null => {
  const byId = new Map(queue.map(item => [item.id, item]))
  if (!byId.has(savedCurrentId)) return null
  const known = new Set(savedIds)
  const ordered = savedIds.flatMap(id => byId.get(id) ?? [])
  const added = queue.filter(item => !item.id || !known.has(item.id))
  const resumed = [...ordered, ...added]
  return { queue: resumed, index: resumed.findIndex(item => item.id === savedCurrentId) }
}

/**
 * Merge per-collection item lists into one, dropping excluded items and items
 * that live in more than one of the selected collections.
 */
export const mergeCollectionItems = (
  perCollection: LearningItem[][],
  excludedIds: Set<string>
): LearningItem[] => {
  const seen = new Set<string>()
  return perCollection.flat().filter(item => {
    if (item.id && (excludedIds.has(item.id) || seen.has(item.id))) return false
    if (item.id) seen.add(item.id)
    return true
  })
}

export interface ProgressSummary {
  newCount: number
  revisedCount: number
  totalRevisions: number
  /** Cards per strength tier, with never-rated cards counted as 'new'. */
  tierCounts: Record<StrengthTier, number>
}

/** Session-wide counters for the header badges, metrics and distribution bar. */
export const summarizeProgress = (
  items: LearningItem[],
  progressMap: Map<string, CardProgress>
): ProgressSummary => {
  const tierCounts = Object.fromEntries(STRENGTH_TIERS.map(t => [t, 0])) as Record<StrengthTier, number>
  let newCount = 0
  let totalRevisions = 0
  for (const item of items) {
    const progress = progressMap.get(item.id!)
    if (isNewProgress(progress)) newCount++
    totalRevisions += progress?.total_attempts ?? 0
    tierCounts[progressTier(progress)]++
  }
  return { newCount, revisedCount: items.length - newCount, totalRevisions, tierCounts }
}
