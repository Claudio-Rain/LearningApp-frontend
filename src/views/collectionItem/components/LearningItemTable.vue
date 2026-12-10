<template>
  <!-- Label/strength filters in plain sight, the search tucked behind a
       magnifier. They narrow the view only; the # column keeps each item's
       place in the full list. -->
  <div v-if="items.length > 0" class="item-filters">
    <!-- Each filter is a pill sized to what it says: its name, or what's
         picked ("Weak +2"). It opens a checklist. -->
    <div class="item-filters__row">
      <v-menu
        v-for="f in selectFilters"
        :key="f.key"
        location="bottom start"
        offset="4"
        :close-on-content-click="false"
      >
        <template #activator="{ props: menuProps }">
          <button
            v-bind="menuProps"
            type="button"
            class="filter-pill"
            :class="{ 'filter-pill--on': filters[f.key].length > 0 }"
          >
            <v-icon :icon="f.icon" size="15" />
            <span class="filter-pill__label">{{ pillLabel(f) }}</span>
            <v-icon icon="mdi-chevron-down" size="16" class="filter-pill__chevron" />
          </button>
        </template>
        <v-card rounded="lg" min-width="200">
          <v-list density="compact">
            <v-list-subheader>{{ f.label }}</v-list-subheader>
            <v-list-item v-for="o in f.options" :key="o.value" @click="toggleOption(f.key, o.value)">
              <template #prepend>
                <v-icon
                  :icon="isPicked(f.key, o.value) ? 'mdi-checkbox-marked' : 'mdi-checkbox-blank-outline'"
                  :color="isPicked(f.key, o.value) ? 'primary' : undefined"
                  size="18"
                />
              </template>
              <v-list-item-title>{{ o.title }}</v-list-item-title>
            </v-list-item>
          </v-list>
        </v-card>
      </v-menu>
      <v-btn
        :icon="searchOpen ? 'mdi-magnify-close' : 'mdi-magnify'"
        size="small"
        :variant="filters.query ? 'tonal' : 'text'"
        :color="filters.query ? 'primary' : undefined"
        :title="searchOpen ? 'Close search' : 'Search questions and answers'"
        class="item-filters__search-btn"
        @click="toggleSearch"
      />
    </div>
    <v-text-field
      v-if="searchOpen"
      ref="searchField"
      v-model="filters.query"
      placeholder="Search questions and answers"
      prepend-inner-icon="mdi-magnify"
      variant="outlined"
      density="compact"
      hide-details
      clearable
      class="item-filters__search"
      @click:clear="filters.query = ''"
      @keydown.esc="toggleSearch"
    />
    <div v-if="filtering" class="item-filters__summary">
      Showing {{ shown.length }} of {{ items.length }} · reordering is off while filtering
      <button type="button" class="item-filters__clear" @click="clearFilters">Clear filters</button>
    </div>
  </div>

  <!-- Rows are in the user's own order (see utils/itemOrder.ts) and can be
       dragged into place. Sorting by the Title header or filtering is a
       temporary view; dragging is off then, since a drop would mean nothing. -->
  <v-data-table
    v-if="items.length > 0"
    v-model:sort-by="sortBy"
    :headers="headers"
    :items="shown"
    :items-per-page="-1"
    hide-default-footer
    density="compact"
    class="item-table"
    :class="{ 'item-table--dragging': dragId, 'item-table--reorderable': canDrag }"
    no-data-text="No items match these filters"
    :row-props="rowProps"
    @click:row="onRowClick"
  >
    <!-- Whole rows, so a sub-collection's items can open with a quiet heading
         row (its name and count) instead of a separate list. -->
    <template #item="{ item, index }">
      <tr v-if="sectionAt(index)" class="section-row">
        <td colspan="3">
          <span class="section-row__title">{{ sectionAt(index)!.title }}</span>
          <span class="section-row__count">{{ sectionAt(index)!.count }}</span>
        </td>
      </tr>
      <tr
        v-bind="rowProps({ item, index })"
        class="v-data-table__tr"
        @click="onRowClick(null, { item })"
        @pointerdown="armHold($event, item)"
        @contextmenu="isTouchScreen && $event.preventDefault()"
      >
        <td class="v-data-table__td v-data-table-column--align-center">
          <span class="row-number">{{ placeOf(item) }}</span>
          <span
            v-if="canDrag && !isTouchScreen"
            class="drag-handle"
            title="Drag to reorder"
            @pointerdown="startDrag($event, item)"
            @click.stop
          >
            <v-icon size="18">mdi-drag</v-icon>
          </span>
        </td>
        <td class="v-data-table__td">
          <!-- Keyed by drop count: a moved row's tooltip never sees the mouse
               leave, so after each drop they're all remounted closed. -->
          <v-tooltip
            :key="`${item.id}-${drops}`"
            location="top"
            open-delay="300"
            max-width="600"
            :disabled="!!dragId || noHover"
          >
            <template #activator="{ props: tooltipProps }">
              <MathText v-bind="tooltipProps" class="item-title" :text="item.title" />
            </template>
            <MathText :text="item.title" />
          </v-tooltip>
        </td>
        <td v-if="!hideDelete" class="v-data-table__td v-data-table-column--align-center">
          <v-btn
            icon="mdi-delete"
            size="x-small"
            variant="text"
            color="grey"
            class="delete-btn"
            @click.stop="emit('delete', item)"
          />
        </td>
      </tr>
    </template>
  </v-data-table>

  <!-- While reading: quiet bars where the rows will be, so the list doesn't
       flash "empty" and then jump into place. -->
  <div v-else-if="loading" class="loading-rows" aria-busy="true" aria-label="Loading items">
    <div v-for="n in 9" :key="n" class="loading-row">
      <span class="loading-bar loading-bar--num" />
      <span class="loading-bar" :style="{ width: `${48 + ((n * 37) % 40)}%` }" />
    </div>
  </div>

  <div v-else class="empty-state">
    <v-icon size="40" color="grey-lighten-1">mdi-book-open-outline</v-icon>
    <p>No learning items yet</p>
  </div>

  <!-- The title riding along under the pointer while a row is dragged. -->
  <Teleport to="body">
    <div v-if="dragItem" class="drag-ghost" :style="{ left: `${ghost.x + 14}px`, top: `${ghost.y + 10}px` }">
      <MathText :text="dragItem.title" />
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { getAllCardProgress } from '@/database'
import type { LearningItem } from '@/database/types'
import MathText from '@/shared/components/MathText.vue'
import { sortByPosition } from '@/utils/itemOrder'
import { isTouchScreen } from '@/utils/touch'
import { ITEM_LABEL_DEFS } from '@/utils/itemLabels'
import {
  activeFilterCount,
  emptyItemFilters,
  filterItems,
  labelFilterOptions,
  strengthFilterOptions,
} from '@/utils/itemFilters'

const props = defineProps<{
  /** In display order: the collection's own items, then each section's. */
  items: LearningItem[]
  selectedId?: string
  /** The opened collection first, then its sub-collections (their path as title). */
  groups?: { id: string; title: string }[]
  /** Still reading: placeholder rows instead of "No learning items yet". */
  loading?: boolean
  /** Phone: no trash on the rows (delete is on the item's own page, while editing). */
  hideDelete?: boolean
}>()

const emit = defineEmits<{
  select: [item: LearningItem]
  delete: [item: LearningItem]
  /** Move the item so it ends up at `toIndex` in the list. */
  reorder: [id: string, toIndex: number]
}>()

const headers = computed(() => [
  { title: '#', key: 'rowNumber', sortable: false, align: 'center' as const, width: '50px' },
  { title: 'Title', key: 'title', sortable: true },
  ...(props.hideDelete ? [] : [{ title: '', key: 'actions', sortable: false, align: 'center' as const, width: '48px' }]),
])

const sortBy = ref<{ key: string; order: 'asc' | 'desc' }[]>([])
const sectioned = computed(() => (props.groups?.length ?? 0) > 1)
// With sections the parent already ordered them (section by section).
const sorted = computed(() => (sectioned.value ? props.items : sortByPosition(props.items)))

// --- filters ----------------------------------------------------------------

const filters = reactive(emptyItemFilters())

const selectFilters = [
  { key: 'strength', short: 'Strength', label: 'How well you know it', icon: 'mdi-chart-line', options: strengthFilterOptions() },
  {
    key: 'priority',
    short: ITEM_LABEL_DEFS.priority.title,
    label: ITEM_LABEL_DEFS.priority.title,
    icon: ITEM_LABEL_DEFS.priority.icon,
    options: labelFilterOptions('priority'),
  },
  {
    key: 'difficulty',
    short: ITEM_LABEL_DEFS.difficulty.title,
    label: ITEM_LABEL_DEFS.difficulty.title,
    icon: ITEM_LABEL_DEFS.difficulty.icon,
    options: labelFilterOptions('difficulty'),
  },
] as const

type FilterKey = (typeof selectFilters)[number]['key']
type Picked = (string | number)[]

const picked = (key: FilterKey) => filters[key] as unknown as Picked
const isPicked = (key: FilterKey, value: string | number) => picked(key).includes(value)
const toggleOption = (key: FilterKey, value: string | number) => {
  const now = picked(key)
  ;(filters[key] as unknown as Picked) = now.includes(value) ? now.filter(v => v !== value) : [...now, value]
}

/** The pill's text: the filter's name, or what's picked ("Weak", "Weak +2"). */
const pillLabel = (f: (typeof selectFilters)[number]) => {
  const values = picked(f.key)
  if (!values.length) return f.short
  const first = (f.options as readonly { value: string | number; title: string }[]).find(o => o.value === values[0])?.title ?? ''
  return values.length > 1 ? `${first} +${values.length - 1}` : first
}

// The search hides behind the magnifier; closing it also clears it, so a
// hidden search can never be quietly filtering the list.
const searchOpen = ref(false)
const searchField = ref<{ focus: () => void } | null>(null)
const toggleSearch = () => {
  searchOpen.value = !searchOpen.value
  if (searchOpen.value) nextTick(() => searchField.value?.focus())
  else filters.query = ''
}

// Study progress, for the "how well you know it" filter. Read once when the
// list opens; it only changes while studying, which happens elsewhere.
const strengthById = ref(new Map<string, number>())
onMounted(async () => {
  const progress = await getAllCardProgress()
  strengthById.value = new Map(progress.map(p => [p.learning_item_id, p.strength_score]))
})

const shown = computed(() => filterItems(sorted.value, filters, id => strengthById.value.get(id)))
const filtering = computed(() => activeFilterCount(filters) > 0)
const clearFilters = () => {
  Object.assign(filters, emptyItemFilters())
  searchOpen.value = false
}

// Each row's number is its place in its section (the whole list when there
// are none), also while filtered.
const places = computed(() => {
  const seen = new Map<string, number>()
  return new Map(sorted.value.map(item => {
    const n = (seen.get(item.collectionId) ?? 0) + 1
    seen.set(item.collectionId, n)
    return [item.id, n]
  }))
})
const placeOf = (item: LearningItem) => places.value.get(item.id) ?? ''

// A heading above the first shown row of each sub-collection. Not while the
// Title column sorts the rows, when sections would be scattered.
const sectionSizes = computed(() => {
  const sizes = new Map<string, number>()
  for (const item of sorted.value) sizes.set(item.collectionId, (sizes.get(item.collectionId) ?? 0) + 1)
  return sizes
})
const sectionAt = (index: number) => {
  if (!sectioned.value || sortBy.value.length > 0) return null
  const item = shown.value[index]
  if (!item || item.collectionId === props.groups![0]!.id) return null
  if (shown.value[index - 1]?.collectionId === item.collectionId) return null
  const title = props.groups!.find(g => g.id === item.collectionId)?.title ?? ''
  return { title, count: sectionSizes.value.get(item.collectionId) ?? 0 }
}

const canDrag = computed(() => sortBy.value.length === 0 && !filtering.value)

// --- drag and drop ----------------------------------------------------------
//
// Pointer events from the grip, not the browser's native drag and drop: a
// native drag swallows every mouse event while it runs, which left the title
// tooltips stuck open and let a slightly shaky click on a row start a drag.

const dragId = ref<string | null>(null)
const dragItem = computed(() => sorted.value.find(i => i.id === dragId.value) ?? null)
// Where the dragged row would land, as a gap index: 0 is above the first row,
// sorted.length below the last.
const dropAt = ref<number | null>(null)
const ghost = reactive({ x: 0, y: 0 })
const drops = ref(0)

let scroller: HTMLElement | null = null
let scrollFrame = 0

const fromIndex = () => sorted.value.findIndex(i => i.id === dragId.value)

// Which gap the pointer is over. Dropping a row right above or below itself
// changes nothing, so those gaps show no line.
const updateDropAt = () => {
  const el = document.elementFromPoint(ghost.x, ghost.y)
  const row = el?.closest<HTMLElement>('tr[data-index]')
  if (!row || !scroller?.contains(row)) return
  const index = Number(row.dataset.index)
  const { top, height } = row.getBoundingClientRect()
  const gap = ghost.y < top + height / 2 ? index : index + 1
  const from = fromIndex()
  // An item moves within its own section: a gap counts only when a row of
  // that section touches it.
  const section = dragItem.value?.collectionId
  const inSection = sorted.value[gap - 1]?.collectionId === section || sorted.value[gap]?.collectionId === section
  dropAt.value = gap === from || gap === from + 1 || !inSection ? null : gap
}

// Near the top or bottom edge of the list, scroll it so a row can be carried
// to the far end of a long list.
const EDGE = 48
const autoScroll = () => {
  scrollFrame = 0
  if (!dragId.value || !scroller) return
  const { top, bottom } = scroller.getBoundingClientRect()
  const speed =
    ghost.y < top + EDGE ? -Math.ceil((top + EDGE - ghost.y) / 4) :
    ghost.y > bottom - EDGE ? Math.ceil((ghost.y - (bottom - EDGE)) / 4) : 0
  if (speed === 0) return
  scroller.scrollTop += speed
  updateDropAt()
  scrollFrame = requestAnimationFrame(autoScroll)
}

const onPointerMove = (event: PointerEvent) => {
  ghost.x = event.clientX
  ghost.y = event.clientY
  updateDropAt()
  if (!scrollFrame) scrollFrame = requestAnimationFrame(autoScroll)
}

const stopDrag = () => {
  window.removeEventListener('pointermove', onPointerMove)
  window.removeEventListener('pointerup', onPointerUp)
  window.removeEventListener('pointercancel', stopDrag)
  window.removeEventListener('keydown', onKeydown, true)
  cancelAnimationFrame(scrollFrame)
  scrollFrame = 0
  scroller = null
  document.body.classList.remove('item-table-dragging')
  dragId.value = null
  dropAt.value = null
}

let lastDropAt = 0

const onPointerUp = () => {
  const id = dragId.value
  const gap = dropAt.value
  const from = fromIndex()
  stopDrag()
  drops.value++
  lastDropAt = Date.now()
  if (!id || gap === null || from < 0) return
  // The gap counts the dragged row itself; the target index doesn't.
  emit('reorder', id, gap > from ? gap - 1 : gap)
}

const onKeydown = (event: KeyboardEvent) => {
  if (event.key !== 'Escape') return
  event.preventDefault()
  event.stopPropagation()
  stopDrag()
}

const beginDrag = (from: HTMLElement, id: string, x: number, y: number) => {
  scroller = from.closest<HTMLElement>('.v-table__wrapper')
  dragId.value = id
  ghost.x = x
  ghost.y = y
  document.body.classList.add('item-table-dragging')
  window.addEventListener('pointermove', onPointerMove)
  window.addEventListener('pointerup', onPointerUp)
  window.addEventListener('pointercancel', stopDrag)
  window.addEventListener('keydown', onKeydown, true)
}

const startDrag = (event: PointerEvent, item: LearningItem) => {
  if (event.button !== 0 || !item.id || dragId.value) return
  // No text selection, no row click, no splitter or other drag starting.
  event.preventDefault()
  event.stopPropagation()
  beginDrag(event.currentTarget as HTMLElement, item.id, event.clientX, event.clientY)
}

// A touch screen has no grip: holding a row still for a moment picks it up.
// Moving first is a scroll, so the hold is dropped.
const HOLD_MS = 400
const HOLD_SLOP = 8
let hold: { timer: number; x: number; y: number } | null = null

const cancelHold = () => {
  if (!hold) return
  clearTimeout(hold.timer)
  hold = null
  window.removeEventListener('pointermove', onHoldMove)
  window.removeEventListener('pointerup', cancelHold)
  window.removeEventListener('pointercancel', cancelHold)
}

const onHoldMove = (event: PointerEvent) => {
  if (hold && Math.hypot(event.clientX - hold.x, event.clientY - hold.y) > HOLD_SLOP) cancelHold()
}

// While a row is carried, the finger moves it instead of scrolling the page.
const blockScroll = (event: TouchEvent) => { if (dragId.value) event.preventDefault() }

const armHold = (event: PointerEvent, item: LearningItem) => {
  if (!isTouchScreen || !canDrag.value || !item.id || dragId.value) return
  cancelHold()
  const row = event.currentTarget as HTMLElement
  const id = item.id
  hold = {
    x: event.clientX,
    y: event.clientY,
    timer: window.setTimeout(() => {
      const { x, y } = hold!
      cancelHold()
      navigator.vibrate?.(10)
      beginDrag(row, id, x, y)
    }, HOLD_MS),
  }
  window.addEventListener('pointermove', onHoldMove)
  window.addEventListener('pointerup', cancelHold)
  window.addEventListener('pointercancel', cancelHold)
}

onMounted(() => window.addEventListener('touchmove', blockScroll, { passive: false }))
onBeforeUnmount(() => {
  cancelHold()
  stopDrag()
  window.removeEventListener('touchmove', blockScroll)
})

const rowProps = ({ item, index }: { item: LearningItem; index: number }) => ({
  'data-index': index,
  'data-item-id': item.id,
  class: [
    props.selectedId && props.selectedId === item.id ? 'selected-row' : '',
    item.id === dragId.value ? 'dragged-row' : '',
    dropAt.value === index ? 'drop-before' : '',
    dropAt.value === sorted.value.length && index === sorted.value.length - 1 ? 'drop-after' : '',
  ],
})

// On a touch screen a tap "hovers" the title, and on a narrow screen the list
// is then hidden, so the tooltip never sees the pointer leave and stays stuck
// over the page. Touch screens get no tooltips, and a click remounts them all
// closed (the same trick as after a drop).
const noHover = isTouchScreen

// --- keyboard / swipe navigation (used by CollectionItemView) ----------------
// The ids in the order the rows are shown right now: after filters and any
// column sort, so "next" is always the row below.
const visibleIds = (): string[] =>
  [...document.querySelectorAll<HTMLElement>('.item-table tr[data-item-id]')].map(tr => tr.dataset.itemId!)

/** Keep the selected row on screen after moving to it with a key. */
const revealSelected = () =>
  nextTick(() => document.querySelector('.item-table tr.selected-row')?.scrollIntoView({ block: 'nearest' }))

defineExpose({ visibleIds, revealSelected })

const onRowClick = (_event: unknown, { item }: { item: LearningItem }) => {
  // Lifting the finger at the end of a drag also lands as a click; it mustn't
  // open the row (on a phone that would swap the list for the item).
  if (Date.now() - lastDropAt < 400) return
  drops.value++
  emit('select', item)
}
</script>

<style scoped>
.item-table {
  flex: 1;
  min-height: 0;
  overflow: hidden;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  /* The rows settle in rather than snap in. */
  animation: rows-in 0.18s ease-out;
}

@keyframes rows-in {
  from { opacity: 0; }
  to { opacity: 1; }
}

.loading-rows {
  flex: 1;
  padding: 8px 16px;
}

.loading-row {
  display: flex;
  align-items: center;
  gap: 22px;
  height: 42px;
  padding-left: 12px;
}

.loading-bar {
  display: block;
  height: 10px;
  border-radius: 5px;
  background: rgba(var(--v-theme-on-surface), 0.07);
  animation: loading-pulse 1.2s ease-in-out infinite;
}

.loading-bar--num {
  width: 14px;
  flex-shrink: 0;
}

@keyframes loading-pulse {
  50% { opacity: 0.45; }
}

@media (prefers-reduced-motion: reduce) {
  .item-table,
  .loading-bar {
    animation: none;
  }
}

.item-filters {
  flex-shrink: 0;
  padding: 0 16px 8px;
}

.item-filters__row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}

.item-filters__search-btn {
  margin-left: auto;
  color: rgba(var(--v-theme-on-surface), 0.6);
}

/* The same pill as the collections filter. */
.filter-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-height: 30px;
  max-width: 200px;
  padding: 0 6px 0 10px;
  border-radius: 999px;
  background: rgba(var(--v-theme-on-surface), 0.06);
  color: rgba(var(--v-theme-on-surface), 0.75);
  font: inherit;
  font-size: 0.82rem;
  font-weight: 500;
  cursor: pointer;
}

.filter-pill:hover {
  background: rgba(var(--v-theme-on-surface), 0.1);
}

.filter-pill--on {
  background: rgba(var(--v-theme-primary), 0.16);
  color: rgb(var(--v-theme-on-surface));
}

.filter-pill__label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.filter-pill__chevron {
  opacity: 0.6;
}

.item-filters__search {
  margin-top: 8px;
}

.item-filters__summary {
  margin-top: 6px;
  font-size: 0.78rem;
  color: rgba(var(--v-theme-on-surface), 0.6);
}

.item-filters__clear {
  margin-left: 6px;
  border: 0;
  padding: 0;
  background: none;
  color: rgb(var(--v-theme-primary));
  font: inherit;
  cursor: pointer;
}

.item-filters__clear:hover {
  text-decoration: underline;
}

.row-number {
  font-size: 0.75rem;
  color: rgba(var(--v-theme-on-surface), 0.5);
}

/* On hover the row number gives way to a grip, so the row reads as movable. */
.drag-handle {
  display: none;
  cursor: grab;
  color: rgba(var(--v-theme-on-surface), 0.55);
}

.item-table--reorderable :deep(tr:hover) .row-number {
  display: none;
}

.item-table--reorderable :deep(tr:hover) .drag-handle {
  display: inline-flex;
  touch-action: none;
}

/* A touch screen has no grip: holding a row picks it up, so a hold mustn't
   select text or open the browser's own menu. */
@media (hover: none) {
  .item-table--reorderable :deep(tr:hover) .row-number {
    display: inline;
  }

  .item-table--reorderable :deep(tbody tr) {
    user-select: none;
    -webkit-user-select: none;
    -webkit-touch-callout: none;
  }
}

/* Mid-drag, every row shows its number again; only the line moves. */
.item-table--dragging :deep(tr) .drag-handle {
  display: none !important;
}

.item-table--dragging :deep(tr) .row-number {
  display: inline !important;
}

:deep(tr.dragged-row) {
  opacity: 0.4;
}

/* The landing spot: a primary-coloured line above (or below) a row. Doubled
   class so it beats the selected row's own inset bar. */
:deep(tr.drop-before.drop-before) {
  box-shadow: inset 0 3px 0 0 rgb(var(--v-theme-primary));
}

:deep(tr.drop-after.drop-after) {
  box-shadow: inset 0 -3px 0 0 rgb(var(--v-theme-primary));
}

.drag-ghost {
  position: fixed;
  z-index: 3000;
  max-width: 420px;
  padding: 4px 10px;
  border-radius: 6px;
  pointer-events: none;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  font-size: 0.85rem;
  background: rgb(var(--v-theme-surface-variant));
  color: rgb(var(--v-theme-on-surface-variant));
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.3);
}

.item-title {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  display: block;
  width: 100%;
  font-size: 0.95rem;
  color: rgba(var(--v-theme-on-surface), 0.85);
}

/* .item-table is this component's root, so it goes outside :deep() — inside
   it the selector would look for .item-table *below* the root and never match. */
.item-table :deep(.v-table__wrapper) {
  flex: 1;
  overflow-y: auto;
  /* Titles already end in an ellipsis; a few stray pixels of width must not
     add a horizontal scrollbar that slides the whole list sideways. */
  overflow-x: hidden;
  /* Room for the scrollbar is kept even when it isn't showing, so the rows
     don't jump narrower/wider as it comes and goes. */
  scrollbar-gutter: stable;
  border: none;
  /* Room below the last row, so the assistant button never covers it. */
  padding-bottom: 80px;
}

/* Rows sit a little in from the edges, so their rounded highlight (hover, or
   the open item) reads as a highlight, not a band across the pane. */
.item-table :deep(table) {
  padding-inline: 8px;
  border-collapse: separate;
}

.item-table :deep(tbody tr > td:first-child) {
  border-radius: 8px 0 0 8px;
}

.item-table :deep(tbody tr > td:last-child) {
  border-radius: 0 8px 8px 0;
}

.item-table :deep(tbody tr:hover > td) {
  background: rgba(var(--v-theme-on-surface), 0.04);
}

.item-table :deep(tbody tr.selected-row > td) {
  background: rgba(var(--v-theme-primary), 0.14) !important;
}

.item-table :deep(tbody tr.selected-row .item-title) {
  font-weight: 500;
}

/* Column headers: small, quiet, out of the way. */
.item-table :deep(th) {
  height: 30px !important;
  font-size: 0.7rem;
  font-weight: 600 !important;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: rgba(var(--v-theme-on-surface), 0.45) !important;
}

:deep(.delete-btn) {
  opacity: 0;
  transition: opacity 0.15s ease;
}

:deep(tr:hover .delete-btn) {
  opacity: 1;
}

/* A touch screen has no hover to reveal it, so it stays in view, faintly. */
@media (hover: none) {
  :deep(.delete-btn) {
    opacity: 0.6;
  }
}

.item-table :deep(td),
.item-table :deep(th) {
  border: none !important;
}

.item-table :deep(table) {
  table-layout: fixed;
  width: 100%;
}

/* Between Vuetify's densities: compact (36px) packed the titles together,
   comfortable (48px) showed few of them on a laptop. */
.item-table :deep(tbody tr > td) {
  height: 42px !important;
}

/* A sub-collection's heading: quiet text with a little air above, so the
   list reads as one list in chapters, not as separate tables. */
.item-table :deep(tbody tr.section-row > td) {
  height: auto !important;
  padding: 18px 12px 6px !important;
  background: none !important;
  cursor: default;
}

.item-table :deep(tbody tr.section-row:first-child > td) {
  padding-top: 6px !important;
}

.section-row__title {
  font-size: 0.78rem;
  font-weight: 600;
  letter-spacing: 0.01em;
  color: rgba(var(--v-theme-on-surface), 0.55);
}

.section-row__count {
  margin-left: 8px;
  font-size: 0.72rem;
  color: rgba(var(--v-theme-on-surface), 0.35);
  font-variant-numeric: tabular-nums;
}

.empty-state {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  color: rgba(var(--v-theme-on-surface), 0.35);
  font-size: 0.85rem;
  padding: 32px;
  text-align: center;
}
</style>

<style>
/* While a row is carried: grabbing cursor everywhere, and no text gets
   selected as the pointer sweeps across the page. */
body.item-table-dragging,
body.item-table-dragging * {
  cursor: grabbing !important;
  user-select: none !important;
}
</style>
