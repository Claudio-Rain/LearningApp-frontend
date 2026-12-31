import { ref, computed, watch, type Ref } from 'vue'
import { useRouter } from 'vue-router'
import { formatISO, parseISO, isToday } from 'date-fns'
import {
  getCollections,
  getLearningItemsIn,
  getAllCardProgress,
  getAllAttemptLogs,
  createAttemptLog,
  createCardProgress,
  updateCardProgress,
  syncCardProgress,
  syncAttemptLogs
} from '@/database'
import type { Collection, LearningItem, CardProgress } from '@/database/types'
import { useExcludedItems } from '@/shared/composables/useExcludedItems'
import { withSubCollections } from '@/utils/subCollections'
import { buildStudyQueue, mergeCollectionItems, nextRound, progressTier, resumeOrder, summarizeProgress } from '../queue'
import type { StrengthTier } from '@/utils/strength'
import type { StudyItem } from '../types'

const SESSION_KEY = 'studySession'
/** A session older than this starts fresh: by then the order by strength is the better one. */
const SESSION_TTL_MS = 12 * 60 * 60 * 1000

interface SavedSession {
  /** The studied collection ids, sorted and joined. */
  deck: string
  order: string[]
  current: string
  /** The strength tiers the session was focused on, if any. */
  focus?: StrengthTier[] | null
  savedAt: number
}

/**
 * The study queue and everything that moves through it: loading the selected
 * collections, the current card, navigation, ratings, and removing cards.
 *
 * Timer restarts are left to the caller — the session only reports when the
 * queue has no other card to go to (advance() returns false) or emptied (removeItem() returns true).
 */
export function useStudySession(collectionIds: Ref<string[]>) {
  const router = useRouter()
  const { excludedItemIds } = useExcludedItems()

  const collections = ref<Collection[]>([])
  // The chosen collections plus their sub-collections — what the queue draws from.
  const studiedIds = ref<Set<string>>(new Set())
  const learningItems = ref<LearningItem[]>([])
  const cardProgressMap = ref<Map<string, CardProgress>>(new Map())
  // Every card of the session, in order. What you move through is studyQueue:
  // all of it, or just the cards of the tiers you focused on.
  const fullQueue = ref<StudyItem[]>([])
  const focusedTiers = ref<StrengthTier[] | null>(null)
  // The focused cards, picked when the focus is set and again on each round.
  // Fixed in between, so rating a card out of its tier doesn't shift the queue.
  const focusedIds = ref<Set<string>>(new Set())
  const studyQueue = computed<StudyItem[]>(() =>
    focusedTiers.value ? fullQueue.value.filter(i => focusedIds.value.has(i.id!)) : fullQueue.value
  )
  const currentIndex = ref(0)
  const isFlipped = ref(false)
  // Progress of the cards rated since the queue was last put in order.
  const ratedThisRound = new Map<string, CardProgress>()
  // Attempts recorded today across every card (loaded from the logs, then
  // bumped locally on each rating so it stays live without re-reading the store).
  const attemptsToday = ref(0)

  const currentItem = computed<StudyItem | undefined>(() => studyQueue.value[currentIndex.value])

  // The badge and counters read the live map, not the queue's snapshot, so a
  // card you go back to shows the rating you just gave it.
  const currentTier = computed(() => progressTier(cardProgressMap.value.get(currentItem.value?.id ?? '')))
  const currentAttempts = computed(() => {
    const id = currentItem.value?.id
    return id ? cardProgressMap.value.get(id)?.total_attempts ?? 0 : 0
  })
  const summary = computed(() => summarizeProgress(learningItems.value, cardProgressMap.value))

  /** Focus on the cards now in `tiers`; false (and no focus) when there are none. */
  const pickFocus = (tiers: StrengthTier[] | null): boolean => {
    const ids = tiers
      ? fullQueue.value.flatMap(({ id }) => {
          const progress = ratedThisRound.get(id!) ?? cardProgressMap.value.get(id!)
          return id && tiers.includes(progressTier(progress)) ? [id] : []
        })
      : []
    focusedIds.value = new Set(ids)
    focusedTiers.value = ids.length ? tiers : null
    return ids.length > 0
  }

  /**
   * Study only the cards in these strength tiers, or every card again with
   * null. The card on screen stays when it's among them.
   */
  const focusOn = (tiers: StrengthTier[] | null) => {
    const current = currentItem.value?.id
    pickFocus(tiers)
    const index = studyQueue.value.findIndex(i => i.id === current)
    currentIndex.value = Math.max(0, index)
    if (index === -1) isFlipped.value = false
  }

  // The session's order and current card, kept so a reload (or reopening the
  // app) comes back to the same card with the same ones after it. Rebuilding
  // the queue from scratch re-sorted it by the ratings just given, so it never
  // matched what you were studying.
  const deckKey = () => [...collectionIds.value].sort().join(',')
  const saveSession = () => {
    const current = currentItem.value?.id
    if (!current) return
    const saved: SavedSession = {
      deck: deckKey(),
      order: fullQueue.value.flatMap(i => (i.id ? [i.id] : [])),
      current,
      focus: focusedTiers.value,
      savedAt: Date.now()
    }
    localStorage.setItem(SESSION_KEY, JSON.stringify(saved))
  }
  watch(() => [currentItem.value?.id, fullQueue.value.length, focusedTiers.value], saveSession)

  const resumeSaved = () => {
    try {
      const saved = JSON.parse(localStorage.getItem(SESSION_KEY) ?? 'null') as SavedSession | null
      if (!saved || saved.deck !== deckKey() || Date.now() - saved.savedAt > SESSION_TTL_MS) return
      const resumed = resumeOrder(fullQueue.value, saved.order, saved.current)
      if (!resumed) return
      fullQueue.value = resumed.queue
      currentIndex.value = resumed.index
      if (saved.focus) focusOn(saved.focus)
      isFlipped.value = false
    } catch {
      // a broken entry just means starting fresh
    }
  }

  /** Load the deck; with `resume`, pick up the saved order and card for it. */
  const loadData = async (resume = true) => {
    if (!collectionIds.value.length) {
      router.push({ name: 'collections' })
      return
    }

    const allCollections = await getCollections()
    collections.value = allCollections.filter(c => c.id && collectionIds.value.includes(c.id))
    if (!collections.value.length) {
      alert('Collection not found')
      router.push({ name: 'collections' })
      return
    }

    studiedIds.value = withSubCollections(collectionIds.value, allCollections)
    const items = await getLearningItemsIn(studiedIds.value)
    learningItems.value = mergeCollectionItems([items], excludedItemIds.value)

    const progressMap = new Map<string, CardProgress>()
    for (const progress of await getAllCardProgress()) {
      progressMap.set(progress.learning_item_id, progress)
    }
    cardProgressMap.value = progressMap

    const allLogs = await getAllAttemptLogs()
    attemptsToday.value = allLogs.filter(log => isToday(parseISO(log.created_at))).length

    fullQueue.value = buildStudyQueue(learningItems.value, progressMap)
    ratedThisRound.clear()
    // A restart keeps the focus; a deck being opened starts whole, or as saved.
    pickFocus(resume ? null : focusedTiers.value)
    if (resume) resumeSaved()
  }

  /**
   * Fold in what a background sync brought, without disturbing the session:
   * cards already queued take their fresh content in place (keeping the
   * progress snapshot the queue was built with), cards that weren't there are
   * appended at the end, and the current card and position stay put.
   */
  const refresh = async () => {
    if (!collectionIds.value.length) return
    const allCollections = await getCollections()
    studiedIds.value = withSubCollections(collectionIds.value, allCollections)
    const items = await getLearningItemsIn(studiedIds.value)
    const fresh = mergeCollectionItems([items], excludedItemIds.value)

    const progressMap = new Map<string, CardProgress>()
    for (const progress of await getAllCardProgress()) {
      progressMap.set(progress.learning_item_id, progress)
    }

    const byId = new Map(fresh.map(item => [item.id, item]))
    for (const queued of fullQueue.value) {
      const item = queued.id ? byId.get(queued.id) : undefined
      if (item) Object.assign(queued, item)
    }
    const queuedIds = new Set(fullQueue.value.map(i => i.id))
    const added = fresh.filter(item => !queuedIds.has(item.id))
    if (added.length) fullQueue.value.push(...buildStudyQueue(added, progressMap))

    learningItems.value = fresh
    cardProgressMap.value = progressMap
  }

  /** Reload from the store and start over at the first card, in fresh study order. */
  const restart = async () => {
    await loadData(false)
    currentIndex.value = 0
    isFlipped.value = false
    saveSession()
  }

  const goTo = (index: number) => {
    if (index === currentIndex.value) return
    currentIndex.value = index
    isFlipped.value = false
  }

  /** Step to the previous card; from the first one, around to the last. */
  const prev = () => {
    const count = studyQueue.value.length
    if (count > 1) goTo((currentIndex.value - 1 + count) % count)
  }

  /**
   * Step to the next card; from the last one, around to the first. If cards
   * were rated, the new round is re-sorted by those ratings, in memory so it's
   * instant. A focus is picked again too: cards that left its tiers drop out,
   * and once none are left the session goes back to every card. Returns false
   * when there is no other card to go to.
   */
  const advance = (): boolean => {
    const count = studyQueue.value.length
    if (count < 2 && !focusedTiers.value) return false
    if (currentIndex.value < count - 1) {
      goTo(currentIndex.value + 1)
      return true
    }
    const lastSeenId = currentItem.value?.id
    if (focusedTiers.value) pickFocus(focusedTiers.value)
    if (ratedThisRound.size) {
      const progress = new Map([...cardProgressMap.value, ...ratedThisRound])
      fullQueue.value = nextRound(fullQueue.value, progress, lastSeenId, i => !focusedTiers.value || focusedIds.value.has(i.id!))
      ratedThisRound.clear()
    }
    currentIndex.value = 0
    isFlipped.value = false
    return currentItem.value?.id !== lastSeenId
  }

  /** Persist a rating of the current card; the local DB write syncs in the background. */
  const recordAttempt = (easeScore: number) => {
    const itemId = currentItem.value?.id
    if (!itemId) return

    const now = formatISO(new Date())
    attemptsToday.value++

    createAttemptLog({
      learning_item_id: itemId,
      ease_score: easeScore,
      is_correct: easeScore > 0,
      created_at: now
    }).then(() => syncAttemptLogs()).catch(() => {})

    const progress = cardProgressMap.value.get(itemId)
    if (progress) {
      const updated = {
        ...progress,
        strength_score: Math.max(0, Math.min(1, progress.strength_score + easeScore)),
        last_reviewed_at: now,
        total_attempts: progress.total_attempts + 1,
        weighted_attempts: progress.weighted_attempts + easeScore
      }
      cardProgressMap.value.set(itemId, updated)
      ratedThisRound.set(itemId, updated)
      updateCardProgress(updated).then(() => syncCardProgress()).catch(() => {})
    } else {
      const created = {
        learning_item_id: itemId,
        strength_score: Math.max(0, easeScore),
        last_reviewed_at: now,
        total_attempts: 1,
        weighted_attempts: easeScore
      }
      ratedThisRound.set(itemId, created)
      // Known here at once, so a second rating right after updates this row.
      cardProgressMap.value.set(itemId, { ...created, id: itemId, syncStatus: 'pending' })
      createCardProgress(created).then(() => syncCardProgress()).catch(console.error)
    }
  }

  /**
   * Drop a card from this session (not from the store). The card that slides
   * into its place comes up face down. Returns true when the queue is now empty.
   */
  const removeItem = (id: string): boolean => {
    const index = studyQueue.value.findIndex(i => i.id === id)
    if (index !== -1) {
      fullQueue.value = fullQueue.value.filter(i => i.id !== id)
      // Removing a card before the current one shifts the current one down.
      if (index < currentIndex.value) currentIndex.value--
    }
    learningItems.value = learningItems.value.filter(i => i.id !== id)
    // That was the last focused card: carry on with the rest.
    if (focusedTiers.value && !studyQueue.value.length) pickFocus(null)
    if (currentIndex.value >= studyQueue.value.length) {
      currentIndex.value = Math.max(0, studyQueue.value.length - 1)
    }
    isFlipped.value = false
    return studyQueue.value.length === 0
  }

  /** Add freshly created cards to this session, at the end of the queue. */
  const appendItems = (items: StudyItem[]) => {
    learningItems.value.push(...items)
    fullQueue.value.push(...items)
    // Cards you just made come up this round, focused or not.
    if (focusedTiers.value) focusedIds.value = new Set([...focusedIds.value, ...items.map(i => i.id!)])
  }

  /** Apply a change to a card wherever this session holds a copy of it. */
  const patchItem = (id: string, patch: Partial<LearningItem>) => {
    const queued = fullQueue.value.find(i => i.id === id)
    if (queued) Object.assign(queued, patch)
    const loaded = learningItems.value.find(i => i.id === id)
    if (loaded) Object.assign(loaded, patch)
  }

  return {
    collections,
    studiedIds,
    learningItems,
    studyQueue,
    focusedTiers,
    focusOn,
    currentIndex,
    currentItem,
    isFlipped,
    attemptsToday,
    currentTier,
    currentAttempts,
    summary,
    loadData,
    refresh,
    restart,
    goTo,
    prev,
    advance,
    recordAttempt,
    removeItem,
    appendItems,
    patchItem
  }
}
