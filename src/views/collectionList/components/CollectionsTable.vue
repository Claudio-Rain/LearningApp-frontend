<template>
  <div class="collections-table-wrap">
    <!-- Floats over the filter bar so showing it doesn't shift the rows mid-drag. -->
    <div
      v-if="showTopLevel"
      class="top-level-drop rounded-lg"
      @dragover="onDragover($event, TOP_LEVEL, 'inside')"
      @dragleave="onDragleave"
      @drop="onDrop($event, TOP_LEVEL, 'inside')"
    >
      <v-icon icon="mdi-arrow-collapse-up" size="small" class="mr-2" />
      Move to top level
    </div>

    <!-- Phone: "Move to…" from the row menu — pick the collection's category. -->
    <v-bottom-sheet :model-value="!!moveRow" @update:model-value="open => { if (!open) moveRow = null }">
      <v-card v-if="moveRow" class="move-sheet">
        <v-list density="comfortable" nav>
          <v-list-subheader>Move "{{ moveRow.label }}" to</v-list-subheader>
          <v-list-item
            v-for="cat in categories"
            :key="cat.id"
            :active="moveRow.categoryId === cat.id"
            @click="moveTo(cat.id ?? null)"
          >
            <template #prepend>
              <span class="move-sheet__mark"><CategoryMark :category="cat" /></span>
            </template>
            <v-list-item-title>{{ cat.title }}</v-list-item-title>
          </v-list-item>
          <v-divider class="my-1" />
          <v-list-item :active="!moveRow.categoryId" @click="moveTo(null)">
            <template #prepend>
              <v-icon icon="mdi-close-circle-outline" size="16" class="move-sheet__none" />
            </template>
            <v-list-item-title>No category</v-list-item-title>
          </v-list-item>
        </v-list>
      </v-card>
    </v-bottom-sheet>

    <div v-if="compact && reordering" class="reorder-bar">
      <v-icon icon="mdi-drag" size="18" />
      <span>Drag a row by its grip to move it</span>
      <v-btn variant="tonal" size="small" color="primary" @click="reordering = false">Done</v-btn>
    </div>

    <v-data-table
      :headers="headers"
      :items="rows"
      :items-per-page="-1"
      hide-default-footer
      :density="compact ? 'default' : 'comfortable'"
      :row-props="rowProps"
      class="rounded-lg collections-table"
      :class="compact ? 'collections-table--compact' : 'resizable-table'"
      @click:row="onRowClick"
    >
      <template v-for="col in RESIZABLE_COLUMNS" #[`header.${col}`]="{ column }" :key="col">
        <span>{{ column.title }}</span>
        <span v-if="!compact" class="resize-handle" @mousedown.stop="startResize($event, col)" />
      </template>

      <!-- One calm bar: how much of it you know well. The per-tier breakdown
           is in the tooltip; empty collections show nothing at all. -->
      <template #item.progress="{ item }">
        <!-- Phone: a plain progress ring, green arc on a faint track. -->
        <svg
          v-if="compact && progressOf(item)?.total"
          class="progress-ring"
          viewBox="0 0 20 20"
          role="img"
          :aria-label="`${progressOf(item)!.known}% known`"
        >
          <title>{{ progressOf(item)!.known }}% known</title>
          <circle class="progress-ring__track" cx="10" cy="10" r="8" />
          <circle
            v-if="progressOf(item)!.known > 0"
            class="progress-ring__arc"
            cx="10"
            cy="10"
            r="8"
            pathLength="100"
            :stroke-dasharray="`${progressOf(item)!.known} 100`"
          />
        </svg>
        <div v-else-if="progressOf(item)?.total" class="progress-cell" :title="progressOf(item)!.summary">
          <div class="progress-bar">
            <div class="progress-fill" :style="{ width: `${progressOf(item)!.known}%` }" />
          </div>
          <span class="progress-pct">{{ progressOf(item)!.known }}%</span>
        </div>
      </template>

      <template #item.starred="{ item }">
        <!-- A finger can't use the browser's drag and drop, so on a touch
             screen rows are carried by this grip instead. -->
        <div class="star-cell">
          <span
            v-if="isTouchScreen"
            class="row-grip"
            title="Drag to move"
            @pointerdown="onGripDown($event, item)"
            @click.stop
            @contextmenu.prevent.stop
          >
            <v-icon icon="mdi-drag" size="20" />
          </span>
          <v-btn
            :icon="item.starred ? 'mdi-star' : 'mdi-star-outline'"
            :color="item.starred ? 'amber-darken-2' : undefined"
            variant="text"
            size="small"
            :title="item.starred ? 'Unstar' : 'Star'"
            @click.stop="emit('update', stored(item), { starred: !item.starred })"
          />
        </div>
      </template>

      <template #item.title="{ item }">
        <div class="title-cell" :style="{ paddingLeft: `${item.depth * (compact ? COMPACT_INDENT : INDENT)}px` }">
          <!-- Phone, reorder mode (from the row menu): the grip that carries the row. -->
          <span
            v-if="compact && reordering"
            class="row-grip"
            title="Drag to move"
            @pointerdown="onGripDown($event, item)"
            @click.stop
            @contextmenu.prevent.stop
          >
            <v-icon icon="mdi-drag" size="20" />
          </span>
          <!-- A wide target, so a near miss doesn't open the collection. -->
          <span
            v-if="item.childCount"
            class="expander"
            role="button"
            :title="collapsed.has(item.id!) ? 'Expand' : 'Collapse'"
            @click.stop="toggleCollapsed(item.id!)"
          >
            <v-icon :icon="collapsed.has(item.id!) ? 'mdi-chevron-right' : 'mdi-chevron-down'" :size="compact ? 24 : 18" />
          </span>
          <span v-else class="expander-spacer" />
          <div class="title-text">
            <div class="title-line">
              <span class="collection-title" :class="{ 'collection-title--top': !item.isSub }" :title="item.label">{{ item.label }}</span>
              <v-icon v-if="!compact && item.starred" icon="mdi-star" size="14" color="amber-darken-2" class="title-star" />
            </div>
            <!-- Only when there is one: an empty "Add description…" on every
                 row was noise. It's written from the row menu. -->
            <div v-if="!compact && item.description" class="collection-desc" :title="item.description">
              {{ item.description }}
            </div>
            <!-- On a phone the category and item columns don't fit, so they
                 ride along under the title. -->
            <div v-if="compact" class="title-meta">
              <v-icon v-if="item.starred" icon="mdi-star" size="14" color="amber-darken-2" />
              <!-- Left out when the list is already filtered to one category:
                   every row would repeat it. -->
              <CollectionCategoryMenu
                v-if="!item.isSub && !hideCategory && item.categoryId"
                plain
                :current="item.categoryId ? categoryMap.get(item.categoryId) : undefined"
                :categories="categories"
                @assign="categoryId => emit('update', stored(item), { categoryId })"
              />
              <span :title="itemsTitle(item)" :class="{ 'items-empty': !item.totalItems }">
                {{ item.totalItems }} item{{ item.totalItems === 1 ? '' : 's' }}
              </span>
            </div>
          </div>
        </div>
      </template>

      <!-- Categories only apply to top-level collections. -->
      <template #item.categoryId="{ item }">
        <CollectionCategoryMenu
          v-if="!item.isSub"
          :current="item.categoryId ? categoryMap.get(item.categoryId) : undefined"
          :categories="categories"
          @assign="categoryId => emit('update', stored(item), { categoryId })"
        />
      </template>

      <!-- One number: everything inside, sub-collections included. -->
      <template #item.numberOfItems="{ item }">
        <span data-items :title="itemsTitle(item)" :class="{ 'items-empty': !item.totalItems }">{{ item.totalItems }}</span>
      </template>

      <template #item.actions="{ item }">
        <!-- On a phone one button opens the row menu, which also stands in for
             the right-click a touch screen doesn't have. -->
        <div v-if="compact" class="action-cell" @click.stop>
          <v-btn
            icon="mdi-dots-vertical"
            variant="text"
            size="small"
            class="menu-btn"
            title="More"
            @click="(e: MouseEvent) => openMenuFrom(e.currentTarget as HTMLElement, item)"
          />
        </div>
        <!-- Shown on the row under the pointer (always on a touch screen). -->
        <div v-else class="action-cell row-actions" :class="{ 'on-hover': !isTouchScreen }" @click.stop>
          <v-btn
            v-if="!isTouchScreen"
            :icon="item.starred ? 'mdi-star' : 'mdi-star-outline'"
            variant="text"
            size="small"
            :title="item.starred ? 'Unstar' : 'Star'"
            @click="emit('update', stored(item), { starred: !item.starred })"
          />
          <v-btn icon="mdi-school-outline" variant="text" size="small" title="Study" @click="emit('study', item.id!)" />
          <v-btn icon="mdi-pencil-outline" variant="text" size="small" title="Rename" @click="emit('rename', stored(item))" />
          <v-btn
            icon="mdi-dots-horizontal"
            variant="text"
            size="small"
            title="More"
            @click="(e: MouseEvent) => openMenuFrom(e.currentTarget as HTMLElement, item)"
          />
        </div>
      </template>
    </v-data-table>

    <!-- Right-click a row: add a collection inside it or right after it (named
         in the menu itself), plus the row's usual actions. -->
    <v-menu v-model="menu.open" :target="[menu.x, menu.y]" location="bottom start" :close-on-content-click="false">
      <v-card v-if="menu.row" class="row-menu" min-width="260">
        <v-list v-if="!menu.adding" density="compact">
          <v-list-subheader class="row-menu__title">{{ menu.row.label }}</v-list-subheader>
          <v-list-item
            prepend-icon="mdi-folder-plus-outline"
            title="Add collection inside"
            @click="startAdd('inside')"
          />
          <v-list-item
            prepend-icon="mdi-plus"
            title="Add collection after"
            @click="startAdd('after')"
          />
          <v-divider class="my-1" />
          <v-list-item prepend-icon="mdi-school" title="Study" @click="runAndClose(() => emit('study', menu.row!.id!))" />
          <!-- On a phone the star and the drag grip aren't on the row; they're here. -->
          <template v-if="compact">
            <v-list-item
              :prepend-icon="menu.row.starred ? 'mdi-star-off-outline' : 'mdi-star-outline'"
              :title="menu.row.starred ? 'Unstar' : 'Star'"
              @click="runAndClose(() => emit('update', stored(menu.row!), { starred: !menu.row!.starred }))"
            />
            <!-- Categories only apply to top-level collections. -->
            <v-list-item
              v-if="!menu.row.isSub"
              prepend-icon="mdi-folder-move-outline"
              title="Move to…"
              @click="openMove(menu.row)"
            />
            <v-list-item
              prepend-icon="mdi-drag"
              title="Reorder collections"
              @click="runAndClose(startReorder)"
            />
          </template>
          <v-list-item
            prepend-icon="mdi-pencil"
            title="Rename"
            @click="runAndClose(() => emit('rename', stored(menu.row!)))"
          />
          <!-- Descriptions are written here; the row only shows one that exists. -->
          <v-list-item
            prepend-icon="mdi-text"
            :title="menu.row.description ? 'Edit description' : 'Add description'"
            @click="runAndClose(() => editDescription(menu.row!))"
          />
          <v-list-item
            prepend-icon="mdi-delete"
            title="Delete"
            base-color="error"
            @click="runAndClose(() => emit('delete', menu.row!.id!))"
          />
        </v-list>
        <div v-else class="row-menu__form">
          <div class="row-menu__hint">
            {{ menu.adding === 'inside' ? `New collection inside "${menu.row.label}"` : `New collection after "${menu.row.label}"` }}
          </div>
          <v-text-field
            ref="nameField"
            v-model="menu.title"
            placeholder="Collection name"
            variant="outlined"
            density="compact"
            hide-details
            :loading="menu.saving"
            :disabled="menu.saving"
            @keydown.enter.prevent="confirmAdd"
            @keydown.esc.prevent="closeMenu"
          />
          <div class="row-menu__actions">
            <v-btn size="small" variant="text" @click="closeMenu">Cancel</v-btn>
            <v-btn size="small" color="primary" variant="flat" :disabled="!menu.title.trim()" @click="confirmAdd">Add</v-btn>
          </div>
        </div>
      </v-card>
    </v-menu>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { useDisplay } from 'vuetify'
import { isTouchScreen } from '@/utils/touch'
import { isOverlayOpen, isTypingTarget, navAction, stepThrough } from '@/utils/keyboardNav'
import type { Category, Collection } from '@/database/types'
import { parentsOf, withSubCollections } from '@/utils/subCollections'
import { knownShare, sumTierCounts, tierSummary, totalOf, type TierCounts } from '@/utils/collectionProgress'
import {
  collectionRows,
  type CollectionRow,
  type DropPosition,
  type ListedCollection
} from '../filters'
import { useResizableColumns } from '../composables/useResizableColumns'
import CollectionCategoryMenu from './CollectionCategoryMenu.vue'
import CategoryMark from '@/shared/components/CategoryMark.vue'

const props = defineProps<{
  /** The collections the filter shows. */
  collections: ListedCollection[]
  /** Every collection, to place the shown ones in the tree and check moves. */
  allCollections: Collection[]
  categories: Category[]
  /** Items per strength tier, by collection id (its own items only). */
  progress: Map<string, TierCounts>
  /** Creates a collection inside or right after another; resolves once saved. */
  addCollectionAt: (title: string, targetId: string, position: 'inside' | 'after') => Promise<unknown>
  /** Leave each row's category out: the filter is already one category. */
  hideCategory?: boolean
}>()

const emit = defineEmits<{
  open: [id: string]
  study: [id: string]
  rename: [collection: Collection]
  delete: [id: string]
  /** Star, description and category edits, made in place in the row. */
  update: [collection: Collection, changes: Partial<Collection>]
  /** A collection dropped before/after/inside another one, or back to the top level (null). */
  move: [id: string, targetId: string | null, position: DropPosition]
}>()

const INDENT = 22
const COMPACT_INDENT = 12
// The title takes whatever room is left, so only the others are resizable.
const RESIZABLE_COLUMNS = ['categoryId', 'numberOfItems', 'progress']
const ACTIONS_WIDTH = isTouchScreen ? 124 : 164
// The star column is only for a touch screen, which has no hover to show the
// star button on and needs the drag grip beside it. Elsewhere a starred
// collection shows a star after its title, and the button is with the row's
// other actions.
const STAR_WIDTH = 92

// A phone gets title, progress and a menu button; wider screens get star,
// title (with its description under it), category, items and progress.
const { xs } = useDisplay()
const compact = xs
/** Phone: rows show their drag grip (turned on from the row menu). */
const reordering = ref(false)
const startReorder = () => { reordering.value = true }

/** Phone: the row whose "Move to…" sheet is open. */
const moveRow = ref<CollectionRow | null>(null)
const openMove = (row: CollectionRow) => {
  closeMenu()
  moveRow.value = row
}
const moveTo = (categoryId: string | null) => {
  if (moveRow.value) emit('update', stored(moveRow.value), { categoryId })
  moveRow.value = null
}

const { widths, startResize } = useResizableColumns({
  categoryId: 150,
  numberOfItems: 80,
  progress: 170
})

// Rows come in tree order (the dragged order within each level), so the table
// itself doesn't sort.
const headers = computed(() => {
  // A phone gets a plain list: title (with its details under it), the
  // percentage and the menu. Star and reorder live in the row menu.
  if (compact.value) {
    return [
      { title: 'Title', key: 'title', sortable: false },
      { title: 'Progress', key: 'progress', sortable: false, align: 'end' as const, width: 30 },
      { title: '', key: 'actions', sortable: false, align: 'center' as const, width: 40 }
    ]
  }
  return [
    ...(isTouchScreen
      ? [{ title: '', key: 'starred', sortable: false, align: 'center' as const, width: STAR_WIDTH, minWidth: STAR_WIDTH }]
      : []),
    { title: 'Title', key: 'title', sortable: false },
    ...(props.hideCategory
      ? []
      : [{ title: 'Category', key: 'categoryId', sortable: false, width: widths.value.categoryId }]),
    { title: 'Items', key: 'numberOfItems', sortable: false, align: 'end' as const, width: widths.value.numberOfItems },
    { title: 'Progress', key: 'progress', sortable: false, width: widths.value.progress },
    { title: '', key: 'actions', sortable: false, align: 'center' as const, width: ACTIONS_WIDTH, minWidth: ACTIONS_WIDTH }
  ]
})

const editDescription = (row: CollectionRow) => {
  const description = prompt('Description:', row.description ?? '')
  if (description !== null) emit('update', stored(row), { description })
}

const categoryMap = computed(() => new Map(props.categories.map(c => [c.id, c])))

// The collection as stored, so edits never save the row's tree fields.
const stored = (row: CollectionRow): Collection => props.allCollections.find(c => c.id === row.id) ?? row

const itemsTitle = (row: CollectionRow) =>
  row.totalItems === row.numberOfItems
    ? undefined
    : `${row.numberOfItems} in this collection, ${row.totalItems} including sub-collections`

// --- Progress ----------------------------------------------------------------

// A row counts its sub-collections too, like the item total beside it.
// Worked out once per row, not on every cell render.
const rowProgress = (row: CollectionRow) => {
  const ids = withSubCollections([row.id!], props.allCollections)
  const counts = sumTierCounts([...ids].map(id => props.progress.get(id)))
  const known = Math.round((knownShare(counts) ?? 0) * 100)
  return {
    counts,
    total: totalOf(counts),
    known,
    summary: `${tierSummary(counts)} — ${known}% known well (good or mastered)`,
  }
}
const progressByRow = computed(() => new Map(rows.value.map(row => [row.id, rowProgress(row)])))
const progressOf = (row: CollectionRow) => progressByRow.value.get(row.id)
// --- Right-click menu --------------------------------------------------------

const menu = reactive({
  open: false,
  x: 0,
  y: 0,
  row: null as CollectionRow | null,
  /** Set once "Add collection…" is picked: the menu turns into a name field. */
  adding: null as 'inside' | 'after' | null,
  title: '',
  saving: false,
})
const nameField = ref<{ focus: () => void } | null>(null)

const openMenu = (event: MouseEvent, row: CollectionRow) => {
  event.preventDefault()
  // A long press that started a drag also fires contextmenu.
  if (drag) return
  Object.assign(menu, { open: true, x: event.clientX, y: event.clientY, row, adding: null, title: '', saving: false })
}

// The row's ⋮ button: the menu opens just under it, lined up with its right edge.
const openMenuFrom = (el: HTMLElement, row: CollectionRow) => {
  const rect = el.getBoundingClientRect()
  Object.assign(menu, { open: true, x: rect.right, y: rect.bottom, row, adding: null, title: '', saving: false })
}

const closeMenu = () => {
  menu.open = false
}

const runAndClose = (action: () => void) => {
  closeMenu()
  action()
}

const startAdd = (position: 'inside' | 'after') => {
  menu.adding = position
  nextTick(() => nameField.value?.focus())
}

const confirmAdd = async () => {
  const title = menu.title.trim()
  const row = menu.row
  if (!title || !row?.id || !menu.adding || menu.saving) return
  const position = menu.adding
  menu.saving = true
  try {
    await props.addCollectionAt(title, row.id, position)
    // Show the new sub-collection rather than hiding it in a collapsed parent.
    if (position === 'inside') setCollapsed(row.id, false)
    closeMenu()
  } finally {
    menu.saving = false
  }
}

// --- Tree --------------------------------------------------------------------

// Persisted so collapsed collections stay collapsed on re-entry.
const COLLAPSED_KEY = 'collectionsCollapsed'
const readCollapsed = (): Set<string> => {
  try {
    return new Set(JSON.parse(localStorage.getItem(COLLAPSED_KEY) ?? '[]'))
  } catch {
    return new Set()
  }
}
const collapsed = ref(readCollapsed())
watch(collapsed, ids => localStorage.setItem(COLLAPSED_KEY, JSON.stringify([...ids])))

const setCollapsed = (id: string, value: boolean) => {
  const next = new Set(collapsed.value)
  if (value) next.add(id)
  else next.delete(id)
  collapsed.value = next
}
const toggleCollapsed = (id: string) => setCollapsed(id, !collapsed.value.has(id))

const rows = computed(() => collectionRows(props.collections, props.allCollections, collapsed.value))

// --- Drag & drop -------------------------------------------------------------
// Drop a collection on the top or bottom edge of a row to place it before or
// after that row (same level), on the middle of a row to put it inside, or on
// the "Move to top level" zone (shown while dragging a sub-collection) to
// take it back out.
//
// While dragging, nothing reactive changes: dragover fires many times a
// second, and re-rendering the table on each one made dragging slow. The drop
// indicators are classes set straight on the element under the pointer.
// The only reactive change (showing the top-level zone) waits until after
// dragstart, since Chrome cancels a drag when the DOM changes during it.

const TOP_LEVEL = 'top-level'

const parents = computed(() => parentsOf(props.allCollections))

interface Drag {
  id: string
  parentId: string | null
  /** The collection and everything inside it: it can't be dropped into any of them. */
  inside: Set<string>
}
let drag: Drag | null = null
const showTopLevel = ref(false)

const targetId = (target: string) => (target === TOP_LEVEL ? null : target)

/** Whether the dragged collection can be dropped there. */
const accepts = (target: string, position: DropPosition) => {
  if (!drag || drag.id === target) return false
  if (target === TOP_LEVEL) return drag.parentId !== null
  const parentId = position === 'inside' ? target : (parents.value.get(target) ?? null)
  if (position === 'inside' && parentId === drag.parentId) return false
  return parentId === null || !drag.inside.has(parentId)
}

let dropEl: HTMLElement | null = null
let dropPosition: DropPosition | null = null
const showDrop = (el: HTMLElement | null, position: DropPosition | null) => {
  if (el === dropEl && position === dropPosition) return
  dropEl?.classList.remove(`drop-${dropPosition}`)
  el?.classList.add(`drop-${position}`)
  dropEl = el
  dropPosition = position
}

// The edges of a row place before/after it; the middle puts inside. An
// expanded row's bottom edge also puts inside, since its sub-collections are
// what shows right below it.
const EDGE = 0.3
const positionIn = (event: DragEvent, row: CollectionRow): DropPosition =>
  positionAt(event.clientY, event.currentTarget as HTMLElement, row)

const positionAt = (clientY: number, rowEl: HTMLElement, row: CollectionRow): DropPosition => {
  const rect = rowEl.getBoundingClientRect()
  const y = (clientY - rect.top) / rect.height
  if (y < EDGE) return 'before'
  const expanded = row.childCount > 0 && !collapsed.value.has(row.id!)
  if (y > 1 - EDGE && !expanded) return 'after'
  return 'inside'
}

// The wheel doesn't scroll during a native drag, so holding the pointer near
// the top or bottom edge scrolls the list, faster the closer it gets.
const SCROLL_EDGE = 80
const MAX_SCROLL_SPEED = 18
let scroller: HTMLElement | null = null
let pointerY: number | null = null
let scrollFrame = 0

const scrollerOf = (el: HTMLElement | null): HTMLElement => {
  for (let node = el?.parentElement; node; node = node.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(node).overflowY) && node.scrollHeight > node.clientHeight) return node
  }
  return document.scrollingElement as HTMLElement
}

const trackPointer = (event: DragEvent) => {
  pointerY = event.clientY
}

const autoScroll = () => {
  if (scroller && pointerY !== null) {
    const isPage = scroller === document.scrollingElement
    const { top, bottom } = isPage ? { top: 0, bottom: window.innerHeight } : scroller.getBoundingClientRect()
    const intoTop = top + SCROLL_EDGE - pointerY
    const intoBottom = pointerY - (bottom - SCROLL_EDGE)
    const depth = intoTop > 0 ? -intoTop : intoBottom > 0 ? intoBottom : 0
    if (depth) {
      scroller.scrollTop += (Math.max(-SCROLL_EDGE, Math.min(SCROLL_EDGE, depth)) / SCROLL_EDGE) * MAX_SCROLL_SPEED
      // The rows move under a finger held still, so the landing spot does too.
      if (touchPoint) updateTouchDrop()
    }
  }
  scrollFrame = requestAnimationFrame(autoScroll)
}

const startAutoScroll = (el: HTMLElement) => {
  scroller = scrollerOf(el)
  document.addEventListener('dragover', trackPointer)
  scrollFrame = requestAnimationFrame(autoScroll)
}

const stopAutoScroll = () => {
  cancelAnimationFrame(scrollFrame)
  document.removeEventListener('dragover', trackPointer)
  scroller = null
  pointerY = null
}

onBeforeUnmount(stopAutoScroll)

let draggedEl: HTMLElement | null = null

const beginDrag = (id: string, rowEl: HTMLElement) => {
  drag = {
    id,
    parentId: parents.value.get(id) ?? null,
    inside: withSubCollections([id], props.allCollections)
  }
  draggedEl = rowEl
  startAutoScroll(draggedEl)
  setTimeout(() => {
    if (!drag) return
    draggedEl?.classList.add('row--dragging')
    showTopLevel.value = drag.parentId !== null
  })
}

const onDragstart = (event: DragEvent, id: string) => {
  beginDrag(id, event.currentTarget as HTMLElement)
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', id)
  }
}

const onDragover = (event: DragEvent, target: string, position: DropPosition) => {
  if (!accepts(target, position)) {
    showDrop(null, null)
    return
  }
  event.preventDefault()
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'
  showDrop(event.currentTarget as HTMLElement, position)
}

// Moving over a cell inside the row also fires dragleave; only leaving the row counts.
const onDragleave = (event: DragEvent) => {
  const el = event.currentTarget as HTMLElement
  if (dropEl === el && !el.contains(event.relatedTarget as Node | null)) showDrop(null, null)
}

const onDragend = () => {
  stopAutoScroll()
  showDrop(null, null)
  draggedEl?.classList.remove('row--dragging')
  draggedEl = null
  drag = null
  showTopLevel.value = false
}

const onDrop = (event: DragEvent, target: string, position: DropPosition) => {
  event.preventDefault()
  const id = drag?.id
  // The collection dropped into keeps its expanded/collapsed state.
  if (id && accepts(target, position)) emit('move', id, targetId(target), position)
  onDragend()
}

// --- Touch drag ----------------------------------------------------------------
// The same moves from the row's grip, with pointer events: the browser's drag
// and drop doesn't work with a finger. Same rules as above (accepts,
// positionAt, the drop classes); the row under the finger is found by its
// data-id. A plain element follows the finger, so nothing reactive changes
// mid-drag here either.

let touchPoint: { x: number; y: number } | null = null
let touchDrop: { target: string; position: DropPosition } | null = null
let ghost: HTMLElement | null = null
let lastDropAt = 0

const touchHit = (x: number, y: number) => {
  const el = document.elementFromPoint(x, y) as HTMLElement | null
  const zone = el?.closest<HTMLElement>('.top-level-drop')
  if (zone) return { el: zone, target: TOP_LEVEL, position: 'inside' as DropPosition }
  const rowEl = el?.closest<HTMLElement>('tr[data-id]')
  const row = rowEl && rows.value.find(r => r.id === rowEl.dataset.id)
  if (!rowEl || !row) return null
  return { el: rowEl, target: row.id!, position: positionAt(y, rowEl, row) }
}

const updateTouchDrop = () => {
  const hit = touchPoint && touchHit(touchPoint.x, touchPoint.y)
  if (hit && accepts(hit.target, hit.position)) {
    showDrop(hit.el, hit.position)
    touchDrop = { target: hit.target, position: hit.position }
  } else {
    showDrop(null, null)
    touchDrop = null
  }
}

const moveGhost = () => {
  if (ghost && touchPoint) ghost.style.transform = `translate(${touchPoint.x + 12}px, ${touchPoint.y - 36}px)`
}

const onTouchMove = (event: PointerEvent) => {
  touchPoint = { x: event.clientX, y: event.clientY }
  pointerY = event.clientY
  moveGhost()
  updateTouchDrop()
}

const endTouchDrag = () => {
  window.removeEventListener('pointermove', onTouchMove)
  window.removeEventListener('pointerup', onTouchUp)
  window.removeEventListener('pointercancel', endTouchDrag)
  ghost?.remove()
  ghost = null
  touchPoint = null
  touchDrop = null
  lastDropAt = Date.now()
  onDragend()
}

const onTouchUp = () => {
  const id = drag?.id
  const dropped = touchDrop
  endTouchDrag()
  if (id && dropped) emit('move', id, targetId(dropped.target), dropped.position)
}

const onGripDown = (event: PointerEvent, row: CollectionRow) => {
  const rowEl = (event.currentTarget as HTMLElement).closest<HTMLElement>('tr')
  if (drag || !row.id || !rowEl) return
  // No scrolling, text selection or row click from the press itself.
  event.preventDefault()
  event.stopPropagation()
  beginDrag(row.id, rowEl)
  touchPoint = { x: event.clientX, y: event.clientY }
  pointerY = event.clientY
  ghost = Object.assign(document.createElement('div'), { className: 'collection-drag-ghost', textContent: row.label })
  document.body.append(ghost)
  moveGhost()
  window.addEventListener('pointermove', onTouchMove)
  window.addEventListener('pointerup', onTouchUp)
  window.addEventListener('pointercancel', endTouchDrag)
}

onBeforeUnmount(() => {
  if (touchPoint) endTouchDrag()
})

// Lifting the finger at the end of a drag also lands as a click; it mustn't
// open the collection.
const onRowClick = (_: Event, { item }: { item: CollectionRow }) => {
  if (Date.now() - lastDropAt < 400) return
  emit('open', item.id!)
}

// --- Keyboard ----------------------------------------------------------------
// ↓/J ↑/K move a highlighted row, → opens a collapsed collection (or steps into
// it), ← closes it (or steps out to its parent), Enter opens, S studies.
const cursorId = ref<string | null>(null)

const moveCursor = (id: string | null | undefined) => {
  if (!id) return
  cursorId.value = id
  nextTick(() => document.querySelector(`.collections-table tr[data-id="${id}"]`)?.scrollIntoView({ block: 'nearest' }))
}

const onTableKeydown = (e: KeyboardEvent) => {
  if (isOverlayOpen() || isTypingTarget(e.target) || e.ctrlKey || e.metaKey || e.altKey) return
  const list = rows.value
  if (!list.length) return
  const at = list.findIndex(r => r.id === cursorId.value)
  const row = at >= 0 ? list[at] : undefined
  const action = navAction(e)
  const handled = (() => {
    if (action === 'next' || action === 'prev') {
      moveCursor(stepThrough(list.map(r => r.id!), cursorId.value ?? undefined, action === 'next' ? 1 : -1))
      return true
    }
    if (!row) return false
    switch (e.key) {
      case 'ArrowRight':
        if (row.childCount && collapsed.value.has(row.id!)) setCollapsed(row.id!, false)
        else if (row.childCount) moveCursor(list[at + 1]?.id)
        return true
      case 'ArrowLeft': {
        if (row.childCount && !collapsed.value.has(row.id!)) setCollapsed(row.id!, true)
        else moveCursor(parentsOf(props.allCollections).get(row.id!))
        return true
      }
      case 'Enter': emit('open', row.id!); return true
      case 's': case 'S': emit('study', row.id!); return true
      default: return false
    }
  })()
  if (handled) e.preventDefault()
}

window.addEventListener('keydown', onTableKeydown)
onBeforeUnmount(() => window.removeEventListener('keydown', onTableKeydown))

const rowProps = ({ item }: { item: CollectionRow }) => ({
  'data-id': item.id,
  class: item.id === cursorId.value ? 'cursor-row' : '',
  // On a touch screen a long press would start the browser's own drag, which
  // fights the grip; rows move only by the grip there.
  draggable: !isTouchScreen,
  onDragstart: (e: DragEvent) => onDragstart(e, item.id!),
  onDragover: (e: DragEvent) => onDragover(e, item.id!, positionIn(e, item)),
  onDragleave,
  onDrop: (e: DragEvent) => onDrop(e, item.id!, positionIn(e, item)),
  onDragend,
  onContextmenu: (e: MouseEvent) => openMenu(e, item)
})
</script>

<style scoped>
.collections-table-wrap {
  position: relative;
}

/* No box around it: the rows sit on the page, split by hairlines. */
.collections-table {
  background: transparent !important;
}

.collections-table :deep(th) {
  height: 36px !important;
  font-size: 0.72rem;
  font-weight: 600 !important;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: rgba(var(--v-theme-on-surface), 0.45) !important;
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.1) !important;
}

.collections-table :deep(td) {
  font-size: 0.95rem;
}

.collections-table :deep(tbody tr) {
  cursor: pointer;
}

/* Wider screens: no lines at all; bold top-level titles and the indent
   already show the groups. The table reaches out by its cell padding, so the
   titles line up with the search box above and the hover highlight sticks
   out a little on both sides. */
.resizable-table {
  margin-inline: -16px;
}

/* The other columns have set widths and the title takes what's left, so a
   very long title ends in "…" instead of widening the table past the page
   (which brought a sideways scrollbar). */
.resizable-table :deep(table) {
  table-layout: fixed;
  width: 100%;
}

.resizable-table :deep(tbody td),
.resizable-table :deep(th) {
  border-bottom: none !important;
}

/* The row under the pointer: a soft, rounded highlight. */
.resizable-table :deep(tbody tr:hover > td) {
  background: rgba(var(--v-theme-on-surface), 0.045);
}

.resizable-table :deep(tbody tr > td:first-child) {
  border-radius: 8px 0 0 8px;
}

.resizable-table :deep(tbody tr > td:last-child) {
  border-radius: 0 8px 8px 0;
}

/* The row the arrow keys are on. */
.resizable-table :deep(tbody tr.cursor-row > td) {
  background: rgba(var(--v-theme-primary), 0.12);
}

.collections-table--compact :deep(tr.cursor-row) {
  background: rgba(var(--v-theme-primary), 0.12);
}

/* Things only the row under the pointer (or the keyboard's row) shows. */
.on-hover {
  opacity: 0;
  transition: opacity 0.12s ease;
}

.collections-table :deep(tr:hover .on-hover),
.collections-table :deep(tr.cursor-row .on-hover),
.collections-table :deep(.on-hover:focus-within),
.collections-table :deep(.on-hover:focus-visible) {
  opacity: 1;
}

.row-actions :deep(.v-btn) {
  color: rgba(var(--v-theme-on-surface), 0.55);
}

.row-actions :deep(.v-btn:hover) {
  color: rgb(var(--v-theme-on-surface));
}

.collections-table :deep(tr.row--dragging) {
  opacity: 0.45;
}

/* Drop indicators, set on the element under the pointer while dragging. */
.collections-table :deep(tr.drop-inside) {
  background: rgba(var(--v-theme-primary), 0.12);
  outline: 2px dashed rgb(var(--v-theme-primary));
  outline-offset: -2px;
}

/* A line on the edge where the collection will land. */
.collections-table :deep(tr.drop-before > td) {
  box-shadow: inset 0 3px 0 rgb(var(--v-theme-primary));
}

.collections-table :deep(tr.drop-after > td) {
  box-shadow: inset 0 -3px 0 rgb(var(--v-theme-primary));
}

.title-cell {
  display: flex;
  align-items: center;
  gap: 4px;
}

.expander,
.expander-spacer {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  flex-shrink: 0;
}

.expander {
  border-radius: 6px;
  cursor: pointer;
  color: rgba(var(--v-theme-on-surface), 0.45);
}

.expander:hover {
  background: rgba(var(--v-theme-on-surface), 0.1);
  color: rgb(var(--v-theme-on-surface));
}

/* Top-level collections lead; the ones inside them sit a step back. */
.collection-title {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 400;
  color: rgba(var(--v-theme-on-surface), 0.78);
}

.collection-title--top {
  font-weight: 600;
  color: rgba(var(--v-theme-on-surface), 0.94);
}

.title-line {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.title-star {
  flex-shrink: 0;
}

.collection-desc {
  margin-top: 1px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 0.8rem;
  color: rgba(var(--v-theme-on-surface), 0.45);
}

.title-text {
  min-width: 0;
  flex: 1;
}

.star-cell {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-wrap: nowrap;
}

/* The touch-screen drag grip, beside the star. touch-action: none so pressing
   it carries the row instead of scrolling the page. */
.row-grip {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 36px;
  vertical-align: middle;
  color: rgba(var(--v-theme-on-surface), 0.45);
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
}

.title-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 2px 8px;
  margin-top: 2px;
  font-size: 0.8rem;
  color: rgba(var(--v-theme-on-surface), 0.55);
}

/* --- phone layout: a plain list, edge to edge, hairlines between rows --- */
.collections-table--compact {
  border: none !important;
  border-radius: 0 !important;
  background: transparent !important;
}

.collections-table--compact :deep(thead) {
  display: none;
}

.collections-table--compact :deep(td),
.collections-table--compact :deep(th) {
  padding: 0 4px !important;
}

.collections-table--compact :deep(td) {
  padding-block: 10px !important;
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.06) !important;
}

.collections-table--compact :deep(td:first-child) {
  padding-left: 8px !important;
}

.collections-table--compact .collection-title {
  white-space: normal;
  overflow-wrap: anywhere;
  font-size: 1rem;
  font-weight: 600;
  color: rgba(var(--v-theme-on-surface), 0.9);
}

.collections-table--compact .title-meta {
  margin-top: 3px;
}

/* Phone progress ring: faint track, green arc clockwise from the top. */
.progress-ring {
  display: block;
  width: 18px;
  height: 18px;
  margin-left: auto;
  transform: rotate(-90deg);
}

.progress-ring circle {
  fill: none;
  stroke-width: 2.5;
}

.progress-ring__track {
  stroke: rgba(var(--v-theme-on-surface), 0.12);
}

.progress-ring__arc {
  stroke: rgb(var(--v-theme-barGood));
  stroke-linecap: round;
}

/* Phone row menu: same tap area, a lighter mark. */
.menu-btn {
  opacity: 0.4;
}

.menu-btn :deep(.v-icon) {
  font-size: 18px;
}

.move-sheet {
  max-height: 70vh;
  overflow-y: auto;
  border-radius: 16px 16px 0 0 !important;
}

.move-sheet__mark {
  display: inline-flex;
  justify-content: center;
  width: 16px;
  margin-right: 14px;
}

.move-sheet__none {
  margin-right: 14px;
  opacity: 0.6;
}

.reorder-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0 16px 8px;
  padding: 6px 6px 6px 12px;
  border-radius: 10px;
  background: rgba(var(--v-theme-primary), 0.1);
  font-size: 0.85rem;
}

.reorder-bar span {
  flex: 1;
}

.collections-table--compact .expander,
.collections-table--compact .expander-spacer {
  width: 28px;
}

.collections-table--compact .progress-bar {
  min-width: 20px;
}

.top-level-drop {
  position: absolute;
  left: 0;
  right: 0;
  bottom: calc(100% + 8px);
  z-index: 2;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 12px;
  border: 2px dashed rgba(var(--v-theme-on-surface), 0.25);
  background: rgb(var(--v-theme-surface));
  color: rgba(var(--v-theme-on-surface), 0.6);
  font-size: 0.9rem;
}

.top-level-drop.drop-inside {
  border-color: rgb(var(--v-theme-primary));
  background: rgba(var(--v-theme-primary), 0.08);
  color: rgb(var(--v-theme-primary));
}

.action-cell {
  display: flex;
  align-items: center;
  justify-content: center;
  white-space: nowrap;
  flex-wrap: nowrap;
  gap: 0;
}

.resize-handle {
  position: absolute;
  right: 0;
  top: 0;
  bottom: 0;
  width: 6px;
  cursor: col-resize;
  user-select: none;
}

.resize-handle:hover {
  background: rgba(var(--v-theme-on-surface), 0.12);
}

.resizable-table :deep(th) {
  position: relative;
  overflow: visible !important;
}

/* --- progress column --- */
.progress-cell {
  display: flex;
  align-items: center;
  gap: 8px;
  cursor: help;
}

.progress-bar {
  flex: 1;
  min-width: 40px;
  height: 4px;
  border-radius: 2px;
  overflow: hidden;
  background: rgba(var(--v-theme-on-surface), 0.08);
}

.progress-fill {
  height: 100%;
  border-radius: 2px;
  background: rgb(var(--v-theme-barGood));
}

.progress-pct {
  min-width: 4ch;
  text-align: right;
  font-size: 0.8rem;
  font-variant-numeric: tabular-nums;
  color: rgba(var(--v-theme-on-surface), 0.5);
}

.collections-table :deep(td:has(> [data-items])) {
  font-variant-numeric: tabular-nums;
  color: rgba(var(--v-theme-on-surface), 0.6);
}

.items-empty {
  color: rgba(var(--v-theme-on-surface), 0.25);
}

/* --- right-click menu --- */
.row-menu__title {
  max-width: 320px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.row-menu__form {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px;
  width: 300px;
}

.row-menu__hint {
  font-size: 0.85rem;
  color: rgba(var(--v-theme-on-surface), 0.7);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.row-menu__actions {
  display: flex;
  justify-content: flex-end;
  gap: 4px;
}
</style>

<style>
/* The collection's name riding along under a finger while its row is carried.
   Created by hand on <body>, so it's styled outside the scoped block. */
.collection-drag-ghost {
  position: fixed;
  left: 0;
  top: 0;
  z-index: 3000;
  max-width: 260px;
  padding: 6px 12px;
  border-radius: 8px;
  pointer-events: none;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  font-size: 0.9rem;
  background: rgb(var(--v-theme-surface-variant));
  color: rgb(var(--v-theme-on-surface-variant));
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.3);
}
</style>
