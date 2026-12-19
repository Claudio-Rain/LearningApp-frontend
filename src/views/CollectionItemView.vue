<template>
  <!-- Side by side on a wide screen. On a narrow one there's room for one pane
       at a time: the list, or the open item (when the URL names one). -->
  <div
    class="split-view"
    :class="{ 'split-view--narrow': narrow, 'split-view--full': narrow && route.name === 'collectionItemView' }"
  >
    <!-- Left panel — item list, resizable (width set inline) -->
    <div
      v-show="!narrow || !showDetail"
      ref="listPane"
      class="split-left"
      :style="narrow ? swipeStyle(listOffset) : { width: leftWidth + 'px', minWidth: leftWidth + 'px' }"
    >
      <CollectionItemHeader
        :title="collection?.title"
        :crumbs="crumbs"
        :compact="narrow"
        :is-clearing="isClearing"
        :clear-progress="clearProgress"
        :can-clear="learningItems.length > 0"
        :can-listen="audioItems.length > 0"
        @back="goBack"
        @download-audio="downloadAudio"
        @add="handleAddLearningItem"
        @study="router.push({ name: 'study', params: { id: collectionId } })"
        @clear-history="clearStudyHistory"
      >
        <template v-if="audioItems.length" #listen>
          <ListenButton
            :id="collectionId"
            ref="listenButton"
            :items="audioItems"
            :title="collection?.title ?? ''"
            :on-current="item => { if (!narrow) selectItem(item) }"
          />
        </template>
      </CollectionItemHeader>

      <LearningItemTable
        ref="itemTable"
        :items="learningItems"
        :groups="groups"
        :loading="loading"
        :selected-id="narrow ? undefined : selectedItem?.id"
        :hide-delete="narrow"
        @select="item => { selectItem(item); listenButton?.jumpTo(item) }"
        @delete="handleDeleteLearningItem"
        @reorder="collectionItems.reorderItem"
      />
    </div>

    <div v-if="selectedItem && !narrow" class="splitter" :class="{ dragging: isDragging }" @mousedown="startDrag" />

    <div
      v-if="selectedItem && (!narrow || showDetail)"
      ref="detailPane"
      class="split-right"
      :style="swipeStyle(detailOffset)"
      @scroll.passive="onDetailScroll"
    >
      <!-- A thin bar naming the collection, so the big question below is the
           page's title. Once the question scrolls under the bar, it shows here
           in the collection's place. -->
      <div v-if="narrow" ref="detailBar" class="detail-back" :class="{ 'detail-back--hidden': barHidden }">
        <v-btn icon="mdi-arrow-left" variant="text" :title="collection?.title ?? 'Back'" @click="closeDetail" />
        <Transition name="bar-title" mode="out-in">
          <span :key="String(titleUnderBar)" dir="auto" class="detail-bar-title" :class="{ 'detail-bar-title--item': titleUnderBar }">
            {{ titleUnderBar ? selectedItem.title : collection?.title }}
          </span>
        </Transition>
        <!-- Swipe to change item; the bar only says where you are. -->
        <span v-if="position" class="detail-count">{{ position.index }}/{{ position.total }}</span>
        <ShareItemButton v-if="reading" icon :item="selectedItem" />
        <!-- The list has no trash on a phone; deleting lives here, while editing. -->
        <v-btn
          v-if="!reading"
          icon="mdi-delete-outline"
          variant="text"
          title="Delete"
          @click="handleDeleteLearningItem(selectedItem)"
        />
        <v-btn
          :icon="reading ? 'mdi-pencil-outline' : 'mdi-check'"
          variant="text"
          :color="reading ? undefined : 'primary'"
          :title="reading ? 'Edit' : 'Done editing'"
          @click="reading = !reading"
        />
      </div>
      <!-- Keyed by mode: math, plots and diagrams read "editable" once, when created. -->
      <LearningItemPanel
        :key="readingNow ? 'reading' : 'editing'"
        :reading="readingNow"
        :item="selectedItem"
        @update:content="(id, content, lastModified) => applyLocalEdit(id, { content }, lastModified)"
        @update:title="(id, title, lastModified, titleContent) => applyLocalEdit(id, { title, titleContent }, lastModified)"
        @update:labels="(id, patch, lastModified) => applyLocalEdit(id, patch, lastModified)"
      />
    </div>

    <CollectionAssistant
      v-if="collection"
      :collection="collection"
      :items="learningItems"
      :open-item="selectedItem"
      :tucked="narrow && showDetail && barHidden"
      :apply-create="applyCreate"
      :apply-delete="applyDelete"
      :apply-update="applyUpdate"
      :apply-labels="applyLabels"
      :apply-move="applyMove"
      :apply-reorder="applyReorder"
      :collections="allCollections"    />
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useItemNavigation } from './collectionItem/composables/useItemNavigation'
import { SWIPE_IGNORE_LIST, useSwipeNav } from './study/composables/useSwipeNav'
import { useRoute, useRouter } from 'vue-router'
import { fromCode } from '@/router/shortIds'
import { useDisplay } from 'vuetify'
import LearningItemPanel from '@/shared/components/editor/LearningItemPanel.vue'
import ShareItemButton from '@/shared/components/ShareItemButton.vue'
import CollectionAssistant from '@/views/collectionItem/components/CollectionAssistant.vue'
import CollectionItemHeader from './collectionItem/components/CollectionItemHeader.vue'
import LearningItemTable from './collectionItem/components/LearningItemTable.vue'
import ListenButton from './collectionItem/components/ListenButton.vue'
import { audioSrcOf, download, joinClips } from '@/utils/audioClip'
import { player, stop as stopAudio } from '@/utils/audioPlayer'
import { useCollectionItems } from './collectionItem/composables/useCollectionItems'
import { useAssistantActions } from './collectionItem/composables/useAssistantActions'
import { useStudyHistoryReset } from './collectionItem/composables/useStudyHistoryReset'
import { useSplitPane } from './collectionItem/composables/useSplitPane'
import type { Category, LearningItem } from '@/database/types'
import { getCategories } from '@/database'
import { setLastCollection } from '@/shared/lastCollection'
import { useDeleteDialog } from '@/shared/composables/useDeleteDialog'
import { useSyncChanges } from '@/shared/composables/useSyncChanges'

const { confirmDelete } = useDeleteDialog()

// This shell wires the pieces together: useCollectionItems owns collection +
// item data and every write, the assistant handlers reuse it, and the
// splitter/reset concerns live in their own composables.
const route = useRoute()
const router = useRouter()
// The address holds short codes; the router has already looked them up.
const collectionId = fromCode(route.params.id!.toString())
const itemId = route.params.itemId ? fromCode(route.params.itemId.toString()) : undefined

const collectionItems = useCollectionItems(collectionId, {
  onMissing: () => router.push({ name: 'collections' })
})
const { collection, allCollections, groups, learningItems, selectedItem, loading, applyLocalEdit } = collectionItems
const { applyCreate, applyDelete, applyUpdate, applyLabels, applyMove, applyReorder } = useAssistantActions(collectionItems)
const { isClearing, progress: clearProgress, clear: clearStudyHistory } =
  useStudyHistoryReset(collection, learningItems)
const { leftWidth, isDragging, startDrag } = useSplitPane()

// The way back: the category (the collections list, filtered to it, with this
// collection's row in view), then each parent collection, outermost first.
setLastCollection(collectionId)
const categories = ref<Category[]>([])
getCategories().then(list => { categories.value = list }).catch(() => {})
const crumbs = computed(() => {
  const byId = new Map(allCollections.value.map(c => [c.id, c]))
  const parents = []
  for (let c = collection.value && byId.get(collection.value.parentId ?? ''); c; c = byId.get(c.parentId ?? ''))
    parents.unshift(c)
  const top = parents[0] ?? collection.value
  const category = top?.categoryId ? categories.value.find(k => k.id === top.categoryId) : undefined
  return [
    category
      ? { title: category.title, to: { name: 'collections', query: { category: category.id } } }
      : { title: 'Collections', to: { name: 'collections' } },
    ...parents.map(p => ({ title: p.title, to: { name: 'collectionView', params: { id: p.id } } }))
  ]
})

// Phone back arrow: where one came from inside the app, else one level up.
const goBack = () => {
  if (window.history.state?.back) router.back()
  else router.push(crumbs.value.at(-1)!.to)
}

// Cards with a spoken version (audio.mjs); the headphones play them in a row.
const audioItems = computed(() => learningItems.value.filter(i => audioSrcOf(i.content)))
const listenButton = ref<InstanceType<typeof ListenButton> | null>(null)
const downloadAudio = () => {
  const name = (collection.value?.title ?? 'collection').replace(/[\\/:*?"<>|]+/g, '').trim()
  download(joinClips(audioItems.value.map(i => audioSrcOf(i.content)!)), `${name}.mp3`)
}

// Below this the list and the editor don't both fit (the list alone is 520px).
const { smAndDown: narrow } = useDisplay()
// The URL names the open item only once one is picked (loading selects the
// first item without putting it there), so on a narrow screen it decides
// whether the list or the item shows.
const showDetail = computed(() => !!route.params.itemId && !!selectedItem.value)

const selectItem = (item: LearningItem) => {
  selectedItem.value = item
  router.replace({ name: 'collectionItemView', params: { id: collectionId, itemId: item.id } })
}

const closeDetail = () => {
  router.replace({ name: 'collectionView', params: { id: collectionId } })
}

const handleAddLearningItem = async () => {
  const title = prompt('Learning item title?')
  if (!title) return
  await collectionItems.addItem(title)
}

const handleDeleteLearningItem = async (item: LearningItem) => {
  await confirmDelete({
    name: `"${item.title}"`,
    details: ['Its study progress'],
    run: async () => {
      // Deleted from its own page on a phone: back to the list.
      if (narrow.value && showDetail.value) closeDetail()
      await collectionItems.deleteItems([item.id!])
    },
  })
}

const itemTable = ref<InstanceType<typeof LearningItemTable> | null>(null)
const listPane = ref<HTMLElement | null>(null)
const detailPane = ref<HTMLElement | null>(null)

// --- reading mode (phone) ----------------------------------------------------
// A phone opens an item to read it: title and content only, no toolbar, labels
// or caret. The pencil in the bar switches to editing; changing item goes back
// to reading.
const reading = ref(true)
const readingNow = computed(() => narrow.value && reading.value)
watch(() => selectedItem.value?.id, () => {
  reading.value = true
  titleUnderBar.value = false
  barHidden.value = false
})

// Phone bar: it slides away while reading down and comes back on any scroll
// up; once the item's title has scrolled under it, the bar shows the title.
const detailBar = ref<HTMLElement | null>(null)
const titleUnderBar = ref(false)
const barHidden = ref(false)
let lastScrollTop = 0
const onDetailScroll = () => {
  const pane = detailPane.value
  const title = pane?.querySelector('.content-title-input')
  if (!pane || !detailBar.value || !title) return
  const top = pane.scrollTop
  if (Math.abs(top - lastScrollTop) > 6) {
    barHidden.value = top > lastScrollTop && top > 60
    lastScrollTop = top
  }
  titleUnderBar.value = title.getBoundingClientRect().bottom <= detailBar.value.getBoundingClientRect().bottom
}

// --- keyboard and swipe navigation ---------------------------------------

const { goItem, goCollection, position } = useItemNavigation({
  table: itemTable,
  items: learningItems,
  selected: selectedItem,
  collections: allCollections,
  collectionId,
  select: selectItem,
  openCollection: id => router.push({ name: 'collectionView', params: { id } }),
  back: () => {
    if (!narrow.value || !showDetail.value) return false
    closeDetail()
    return true
  },
})

// Swipe the open item to turn to the next / previous one (like the study cards),
// and swipe the list (phone) to go to the next / previous collection.
const { offset: detailOffset } = useSwipeNav(detailPane, { prev: () => goItem(-1), next: () => goItem(1) })
const { offset: listOffset } = useSwipeNav(
  listPane,
  { prev: () => goCollection(-1), next: () => goCollection(1) },
  SWIPE_IGNORE_LIST,
)
const swipeStyle = (offset: number) =>
  offset ? { transform: `translateX(${offset}px)`, transition: 'none' } : undefined

onMounted(async () => {
  await collectionItems.load(itemId)
  void collectionItems.refresh()
})
// Cards changed elsewhere (another device, the assistant) show up while open.
useSyncChanges(['collections', 'learningItems', 'excludedItems'], () => void collectionItems.reload())
// Leaving the collection stops its Listen.
onBeforeUnmount(() => {
  if (player.queue?.id === collectionId) stopAudio()
})
</script>

<style scoped>
.split-view {
  display: flex;
  height: calc(100vh - 60px - var(--safe-top));
  /* The dynamic unit follows mobile browser bars coming and going. */
  height: calc(100dvh - 60px - var(--safe-top));
  overflow: hidden;
}
/* Phone reading an item: the app bar is hidden (AppBar.vue), so the item gets the whole screen. */
.split-view--full {
  height: calc(100vh - var(--safe-top));
  height: calc(100dvh - var(--safe-top));
}

.split-left {
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

/* One pane at a time, each taking the full width. */
.split-view--narrow .split-left {
  flex: 1;
  min-width: 0;
}

/* On a phone this is the only bar above the item. It sticks to the top while the
   item scrolls; the question's title moves into it once it scrolls away. */
.detail-back {
  position: sticky;
  top: 0;
  z-index: 2;
  flex-shrink: 0;
  padding: 2px 4px;
  display: flex;
  align-items: center;
  gap: 2px;
  background: rgb(var(--v-theme-surface));
  /* Muted, so the bar recedes and the item's title leads. */
  color: rgba(var(--v-theme-on-surface), 0.55);
  transition: transform 0.2s ease;
}
.detail-back--hidden {
  transform: translateY(-100%);
}
.detail-bar-title {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 0.9rem;
  font-weight: 400;
}
.detail-bar-title--item {
  color: rgba(var(--v-theme-on-surface), 0.85);
  font-weight: 600;
}
.detail-count {
  font-size: 0.85rem;
  font-variant-numeric: tabular-nums;
  padding-inline: 6px;
}
.bar-title-enter-active,
.bar-title-leave-active {
  transition: opacity 0.12s, transform 0.12s;
}
.bar-title-enter-from {
  opacity: 0;
  transform: translateY(6px);
}
.bar-title-leave-to {
  opacity: 0;
  transform: translateY(-6px);
}
.detail-back :deep(.v-btn) {
  color: inherit;
}
.split-left,
.split-right {
  transition: transform 0.2s ease;
}

/* Draggable divider between the table and the editor */
.splitter {
  width: 4px;
  flex-shrink: 0;
  cursor: col-resize;
  background: rgb(var(--v-theme-surface));
}

.splitter:hover,
.splitter.dragging {
  background: rgba(var(--v-theme-primary), 0.5);
}

/* Right panel — fills remaining space */
.split-right {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  overflow-y: auto;
  /* Wide content scrolls inside its own block (code, tables, formulas); the
     panel itself never slides sideways under a finger. */
  overflow-x: hidden;
  /* Same as the item list: a scrollbar showing up mustn't reflow the card. */
  scrollbar-gutter: stable;
  /* Room below the card, so the assistant button never covers its end. */
  padding-bottom: 80px;
}
</style>
