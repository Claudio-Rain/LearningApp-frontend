<template>
  <div class="flashcard-study">
    <div class="study-header">
      <StudyHeader
        v-model:present-pace="presentation.pace.value"
        :current-index="currentIndex"
        :total="studyQueue.length"
        :strength="strengthTier(currentStrengthScore)"
        :editing="editing"
        :has-item="!!currentItem"
        :chat-open="chatOpen"
        :code-open="codeOpen"
        :presenting="presenting"
        :present-duration="presentation.duration.value"
        :present-ring-key="presentation.ringKey.value"
        :present-ring-offset="presentation.ringOffset.value"
        :present-held="presenting && presentation.held.value"
        @toggle-present="togglePresent"
        @prev="prev"
        @next="next"
        @jump="goTo"
        @add="addDialog = true"
        @toggle-chat="toggleChat"
        @toggle-code="toggleCode"
        @edit="editing = true"
        @done="editing = false"
        @delete="deleteDialog = true"
        @exclude="excludeDialog = true"
      />
      <!-- While presenting, the numbers step aside: just the card. -->
      <StudyMetrics
        v-if="currentItem && !presenting"
        :time-left="timer.timeLeft.value"
        :total-seconds="studyTimerSeconds"
        :attempts-today="attemptsToday"
        :current-attempts="currentAttempts"
        :total-revisions="summary.totalRevisions"
        :card-count="learningItems.length"
        :studied-count="summary.revisedCount"
        :queue-count="summary.newCount + summary.revisedCount"
        :tier-counts="summary.tierCounts"
      />
      <!-- Only once everything in the deck is learned: then the excluded cards
           are worth offering, not before. -->
      <div v-if="showExcludedNotice" class="excluded-notice">
        <v-icon size="18">mdi-cards-outline</v-icon>
        <span>
          {{ studyQueue.length ? "You've learned every card here." : 'Nothing left to study here.' }}
          <strong>{{ excludedHere.length }} more {{ excludedHere.length === 1 ? 'card is' : 'cards are' }} excluded</strong>
          — study {{ excludedHere.length === 1 ? 'it' : 'them' }} too?
        </span>
        <v-btn size="small" variant="flat" color="primary" :loading="including" @click="includeExcluded">Add them</v-btn>
      </div>
    </div>

    <AddQuestionsDialog
      v-model="addDialog"
      :cards="cards"
      :preferred-collection-id="currentItem?.collectionId ?? collectionIds[0] ?? null"
      @notify="notify"
    />

    <ConfirmItemDialog v-model="excludeDialog" title="Exclude item?" confirm-label="Exclude" color="warning" @confirm="excludeCurrentItem">
      "<strong>{{ currentItem?.title }}</strong>" will be excluded from future study sessions.
    </ConfirmItemDialog>

    <ConfirmItemDialog v-model="deleteDialog" title="Delete item?" confirm-label="Delete" color="error" :loading="deleting" @confirm="deleteCurrentItem">
      "<strong>{{ currentItem?.title }}</strong>" will be permanently deleted along with its progress and attempt history.
    </ConfirmItemDialog>

    <v-snackbar v-model="toast.show" :color="toast.error ? 'error' : 'success'" timeout="4000">
      {{ toast.message }}
    </v-snackbar>

    <CardChatPanel
      v-show="chatOpen"
      ref="chatPanel"
      :item="currentItem"
      :cards="cards"
      @close="chatOpen = false"
      @notify="notify"
      @delete-item="deleteItem"
    />

    <div v-if="editing && editableItem" class="edit-mode">
      <LearningItemPanel :item="editableItem" @update:title="onEditTitle" @update:content="onEditContent" />
    </div>

    <div v-else class="study-container" :class="{ 'with-code': codeOpen }">
      <StudyFlashcard
        v-if="currentItem"
        ref="flashcard"
        :item="currentItem"
        :flipped="isFlipped"
        :smooth="presenting"
        :style="swipeStyle"
        @flip="isFlipped = !isFlipped"
        @rate="rate"
        @rating-hover="ratingHover = $event"
      />
      <div v-else-if="loading" class="empty-state">
        <v-progress-circular indeterminate size="32" width="3" color="grey" />
      </div>
      <div v-else class="empty-state">
        <v-icon size="40" color="grey-lighten-1">mdi-book-open-outline</v-icon>
        <p>No items to study</p>
      </div>

      <StudyCodeAside v-if="codeOpen" ref="codeAside" @close="codeOpen = false" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, watch, nextTick } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { IDLE_PRESENT_EVENT, IDLE_PRESENT_QUERY, rememberLastStudy } from '@/shared/composables/useIdlePresentation'
import { fromCode } from '@/router/shortIds'
import type { JSONContent } from '@tiptap/vue-3'
import LearningItemPanel from '@/shared/components/editor/LearningItemPanel.vue'
import { startSyncEngine, getCollections, pullLearningItems, pullCardProgress, removeLearningItem } from '@/database'
import type { LearningItem } from '@/database/types'
import { withSubCollections } from '@/utils/subCollections'
import { strengthTier } from '@/utils/strength'
import { useExcludedItems } from '@/shared/composables/useExcludedItems'
import { useStudyViewCollection } from '@/shared/composables/useStudyViewCollection'
import { useStudyTimer } from '@/shared/composables/useStudyTimer'
import StudyHeader from './study/components/StudyHeader.vue'
import StudyMetrics from './study/components/StudyMetrics.vue'
import StudyFlashcard from './study/components/StudyFlashcard.vue'
import AddQuestionsDialog from './study/components/AddQuestionsDialog.vue'
import ConfirmItemDialog from './study/components/ConfirmItemDialog.vue'
import CardChatPanel from './study/components/CardChatPanel.vue'
import StudyCodeAside from './study/components/StudyCodeAside.vue'
import { usePresentation } from './study/composables/usePresentation'
import { useStudySession } from './study/composables/useStudySession'
import { useCountdown } from './study/composables/useCountdown'
import { useCardFactory } from './study/composables/useCardFactory'
import { useStudyShortcuts } from './study/composables/useStudyShortcuts'
import { useSwipeNav } from './study/composables/useSwipeNav'

const route = useRoute()
const router = useRouter()
const { studyViewCollectionIds } = useStudyViewCollection()
// A route id (single or comma-separated) wins; otherwise fall back to the
// selection stored by Study Options. Computed because Vue Router reuses this
// component when only the :id param changes.
const collectionIds = computed<string[]>(() => {
  const routeId = route.params.id ? route.params.id.toString() : null
  return routeId ? routeId.split(',').filter(Boolean).map(fromCode) : studyViewCollectionIds.value
})
// The idle switch comes back to this same deck.
watch(collectionIds, ids => { if (route.name === 'study') rememberLastStudy(ids.filter(Boolean)) }, { immediate: true })

const session = useStudySession(collectionIds)
const {
  learningItems,
  studyQueue,
  currentIndex,
  currentItem,
  isFlipped,
  attemptsToday,
  currentStrengthScore,
  currentAttempts,
  summary,
  goTo,
  prev
} = session

const { toggleExclusion } = useExcludedItems()
const { studyTimerSeconds } = useStudyTimer()

// --- Panels and dialogs ----------------------------------------------------

// Until the local cards are read: a spinner, not "No items to study".
const loading = ref(true)
const addDialog = ref(false)
const deleteDialog = ref(false)
const excludeDialog = ref(false)
const deleting = ref(false)
const editing = ref(false)
const chatOpen = ref(false)
const codeOpen = ref(false)
const chatPanel = ref<InstanceType<typeof CardChatPanel> | null>(null)
const codeAside = ref<InstanceType<typeof StudyCodeAside> | null>(null)

const toast = ref({ show: false, message: '', error: false })
const notify = (message: string, error = false) => {
  toast.value = { show: true, message, error }
}

const { excludedHere, allLearned } = session
const including = ref(false)
const showExcludedNotice = computed(() =>
  !loading.value && !presenting.value && !editing.value && excludedHere.value.length > 0 && allLearned.value)
const includeExcluded = async () => {
  including.value = true
  try {
    const count = await session.includeExcluded()
    notify(`${count} ${count === 1 ? 'card' : 'cards'} added to this deck's study`)
  } catch (error) {
    console.error('Failed to include excluded cards:', error)
    notify("Couldn't add the excluded cards", true)
  } finally {
    including.value = false
  }
}

const toggleChat = async () => {
  chatOpen.value = !chatOpen.value
  if (chatOpen.value) {
    await nextTick()
    chatPanel.value?.focus()
  }
}

const toggleCode = async () => {
  codeOpen.value = !codeOpen.value
  if (codeOpen.value) {
    await nextTick()
    codeAside.value?.focus()
  }
}

const closeTopPanel = () => {
  if (chatOpen.value) chatOpen.value = false
  else if (codeOpen.value) codeOpen.value = false
  else return false
  return true
}

// --- Timer and navigation --------------------------------------------------

/** Reload the queue from the store and start again from the first card. */
const restartSession = async () => {
  await session.restart()
  // currentIndex may already be 0, so its watcher won't restart the timer.
  startCardTimer()
}

const next = async () => {
  if (!session.advance()) await restartSession()
}

// When a card's time runs out, move on to the next one.
const timer = useCountdown(studyTimerSeconds, next)

// --- Presentation mode -------------------------------------------------------

// The pointer resting on the ratings holds the presentation, so the card
// doesn't move on just as you go to rate it.
const ratingHover = ref(false)
watch([() => currentItem.value?.id, isFlipped], () => { ratingHover.value = false })

const presentation = usePresentation({
  item: currentItem,
  flipped: isFlipped,
  held: computed(() =>
    ratingHover.value || addDialog.value || editing.value || chatOpen.value || codeOpen.value ||
    deleteDialog.value || excludeDialog.value
  ),
  flip: () => { isFlipped.value = true },
  next: () => void next()
})
const presenting = presentation.active

// Presentation keeps its own time per side, so the per-card timer sits out
// while it runs and starts fresh when it stops.
const startCardTimer = () => {
  if (presenting.value) timer.pause()
  else timer.start()
}

const togglePresent = () => {
  presentation.toggle()
  startCardTimer()
}

// Idle for a while (useIdlePresentation): present by itself. Like a
// screensaver, the first touch afterwards only stops it, on the card it was on,
// and does nothing else (it doesn't flip or rate by accident).
const idlePresenting = ref(false)
const startIdlePresenting = () => {
  if (presenting.value || !currentItem.value) return
  togglePresent()
  idlePresenting.value = true
}
const WAKE_EVENTS = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const
const wakeUp = (event: Event) => {
  if (!idlePresenting.value) return
  idlePresenting.value = false
  event.preventDefault()
  event.stopImmediatePropagation()
  if (presenting.value) togglePresent()
}
onMounted(() => {
  window.addEventListener(IDLE_PRESENT_EVENT, startIdlePresenting)
  for (const e of WAKE_EVENTS) window.addEventListener(e, wakeUp, { capture: true })
})
onUnmounted(() => {
  window.removeEventListener(IDLE_PRESENT_EVENT, startIdlePresenting)
  for (const e of WAKE_EVENTS) window.removeEventListener(e, wakeUp, { capture: true })
})
// Turned off by hand (the button or P) before any touch: nothing left to wake.
watch(presenting, on => { if (!on) idlePresenting.value = false })

// On a touch screen, swipe right for the previous card and left for the next,
// the same as the header's arrows. The card follows the finger while it moves.
const flashcard = ref<{ $el: HTMLElement } | null>(null)
const { offset: swipeOffset } = useSwipeNav(
  computed(() => flashcard.value?.$el ?? null),
  { prev, next: () => void next() }
)
const swipeStyle = computed(() => ({
  transform: swipeOffset.value ? `translateX(${swipeOffset.value}px)` : undefined,
  transition: swipeOffset.value ? 'none' : 'transform 0.2s ease-out',
}))

const rate = (ease: number) => {
  session.recordAttempt(ease)
  next()
}

watch(currentIndex, startCardTimer)

// Freeze the timer while adding a question, editing the card, chatting, or
// coding, and resume where it left off. Otherwise it could advance to the next
// card mid-interaction and the interaction would land on the wrong item.
// (Presentation mode holds itself for the same reasons.)
watch([addDialog, editing, chatOpen, codeOpen], (now, before) => {
  if (now.some(Boolean)) timer.pause()
  else if (before.some(Boolean) && !presenting.value) timer.resume()
})

// --- Removing cards --------------------------------------------------------

// After a removal, the card that slid into place gets a fresh timer here:
// currentIndex is often unchanged, so its watcher won't do it.

// Takes an id rather than reading the current card, so the split flow deletes
// the card it split even if the session moved on while cards were created.
const deleteItem = async (id: string) => {
  deleting.value = true
  try {
    session.removeItem(id)
    deleteDialog.value = false
    startCardTimer()
    // Reload only after the store delete, or the card would come right back.
    await removeLearningItem(id)
    if (studyQueue.value.length === 0) await restartSession()
  } catch (error) {
    console.error('Error deleting item:', error)
  } finally {
    deleting.value = false
  }
}

const deleteCurrentItem = () => {
  const id = currentItem.value?.id
  if (id) deleteItem(id)
}

const excludeCurrentItem = async () => {
  const id = currentItem.value?.id
  if (!id) return
  excludeDialog.value = false
  await toggleExclusion(id, true)
  if (session.removeItem(id)) await restartSession()
  else startCardTimer()
}

// --- Creating and editing cards --------------------------------------------

const cards = useCardFactory(() => [...session.studiedIds.value], session)

const editableItem = computed<LearningItem | null>(() => {
  if (!currentItem.value) return null
  const { progress: _progress, ...item } = currentItem.value
  return item
})

const onEditTitle = (_id: string, title: string, _lastModified: string, titleContent: JSONContent | null) => {
  if (!currentItem.value) return
  currentItem.value.title = title
  // Drop the key rather than setting it undefined: this object is spread
  // straight into a Firestore write on the next content edit.
  if (titleContent) currentItem.value.titleContent = titleContent
  else delete currentItem.value.titleContent
}

const onEditContent = (_id: string, content: JSONContent) => {
  if (currentItem.value) currentItem.value.content = content
}

// --- Keyboard and lifecycle ------------------------------------------------

useStudyShortcuts({
  closeTopPanel,
  isBlocked: () => editing.value || deleteDialog.value || addDialog.value,
  hasItem: () => !!currentItem.value,
  isFlipped: () => isFlipped.value,
  toggleChat,
  toggleCode,
  togglePresent,
  flip: () => { isFlipped.value = !isFlipped.value },
  prev,
  next,
  rate
})

// Vue Router reuses this component when navigating between /study/:id and
// /study, so rebuild the queue whenever the effective id set changes.
watch(collectionIds, async (ids, oldIds) => {
  if (route.name !== 'study') return
  if (ids.length === oldIds.length && ids.every(id => oldIds.includes(id))) return
  currentIndex.value = 0
  isFlipped.value = false
  await session.loadData()
  startCardTimer()
})

// The first card comes from what's already on this device, so it shows at
// once; the pull from Firebase runs behind it and is folded in when it lands.
// Waiting for the pull first left a blank "No items to study" screen for as
// long as the network took.
const pullInBackground = async () => {
  if (!navigator.onLine || !collectionIds.value.length) return
  try {
    const ids = withSubCollections(collectionIds.value, await getCollections())
    await Promise.all([...[...ids].map(id => pullLearningItems(id)), pullCardProgress()])
  } catch (error) {
    console.error('Background pull failed:', error)
    return
  }
  if (route.name !== 'study') return
  // Nothing was here yet (first visit on this device): start from the pull.
  // Otherwise fold it in without moving the user off their card.
  if (studyQueue.value.length === 0) await restartSession()
  else await session.refresh()
}

// The card scrolls inside itself; the page around it never does (App.vue).
onMounted(() => document.documentElement.classList.add('no-page-scroll'))
onUnmounted(() => document.documentElement.classList.remove('no-page-scroll'))

onMounted(async () => {
  startSyncEngine()
  try {
    await session.loadData()
    startCardTimer()
    const pulling = pullInBackground()
    // With nothing on this device yet, keep the spinner until the pull lands.
    if (studyQueue.value.length === 0) await pulling
  } finally {
    loading.value = false
  }
  // Opened by the idle timer: start presenting, and drop the flag from the URL.
  if (route.query[IDLE_PRESENT_QUERY]) {
    startIdlePresenting()
    const { [IDLE_PRESENT_QUERY]: _, ...query } = route.query
    void router.replace({ query })
  }
})
</script>

<style scoped>
.flashcard-study {
  display: flex;
  flex-direction: column;
  background: rgb(var(--v-theme-surface));
  overflow: hidden;
  height: calc(100svh - var(--v-layout-top, 0px));
}

.study-header {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 4px 16px;
  background-color: rgb(var(--v-theme-surface));
  flex-shrink: 0;
}

.edit-mode {
  flex: 1;
  overflow-y: auto;
  padding: 8px 12px;
}

.study-container {
  flex: 1;
  display: flex;
  justify-content: center;
  overflow: hidden;
}

/* With the scratchpad docked, the auto margins keep the card centred in what
   is left rather than letting the panel drag it off-centre. */
.study-container.with-code {
  justify-content: flex-start;
}

.study-container.with-code .flashcard-wrapper {
  margin: 0 auto;
}

.excluded-notice {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 12px;
  border-radius: 10px;
  background: rgba(var(--v-theme-primary), 0.12);
  color: rgb(var(--v-theme-on-surface));
  font-size: 0.875rem;
}

.excluded-notice span {
  flex: 1;
}

.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  color: rgba(var(--v-theme-on-surface), 0.35);
  font-size: 0.85rem;
}

/* Too narrow to sit beside the card, so the scratchpad stacks under it. */
@media (max-width: 900px) {
  .study-container.with-code {
    flex-direction: column;
  }
}

@media (max-width: 600px) {
  .study-header {
    gap: 8px;
    padding: 4px 12px;
  }
}
</style>
