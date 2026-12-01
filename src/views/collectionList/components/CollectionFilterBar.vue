<template>
  <!-- One filter at a time, so one button naming it (a row of chips looked
       multi-select, and on a phone hid the active one off screen). It opens
       every option with its count: a sheet on a phone, a menu elsewhere.
       The categories are managed right there too: Edit lets them be dragged
       into order, renamed, recolored and deleted, and New category adds one. -->
  <div class="filter-select">
    <!-- The menu opens itself from its activator; only the sheet needs the click
         (setting it here too made the menu toggle shut on the same click). -->
    <button ref="trigger" type="button" class="filter-trigger" @click="xs && (sheet = true)">
      <v-icon v-if="active?.value === 'starred'" icon="mdi-star" size="14" :color="active.color" />
      <span v-else-if="active && isCategory(active.value)" class="filter-dot" :style="{ backgroundColor: active.color }" />
      <span class="filter-trigger__label">{{ active?.label ?? 'All' }}</span>
      <v-icon icon="mdi-chevron-down" size="18" />
    </button>
    <span class="filter-shown"><slot name="count" /></span>

    <component
      :is="xs ? VBottomSheet : VMenu"
      v-model="sheet"
      v-bind="xs ? {} : { activator: trigger ?? undefined, location: 'bottom start', maxHeight: 520, closeOnContentClick: false }"
    >
      <v-card class="filter-sheet" :class="{ 'filter-sheet--menu': !xs }" :min-width="xs ? undefined : 280">
        <v-list density="comfortable" nav>
          <v-list-item
            v-for="opt in builtIns"
            :key="opt.value"
            :active="selected === opt.value"
            @click="pick(opt.value)"
          >
            <template #prepend>
              <span class="mark">
                <v-icon v-if="opt.value === 'starred'" icon="mdi-star" size="16" :color="opt.color" />
              </span>
            </template>
            <v-list-item-title>{{ opt.label }}</v-list-item-title>
            <template #append>
              <span class="filter-count">{{ counts[opt.value] }}</span>
            </template>
          </v-list-item>

          <div class="section-head">
            <span>Categories</span>
            <button v-if="categories.length" type="button" class="section-head__btn" @click="editing = !editing">
              {{ editing ? 'Done' : 'Edit' }}
            </button>
          </div>

          <div ref="rowsEl">
            <v-list-item
              v-for="cat in shown"
              :key="cat.id"
              :data-cat-id="cat.id"
              :active="!editing && selected === cat.id"
              :link="!editing"
              :class="{ 'cat-row--dragged': cat.id === dragId }"
              @click="!editing && pick(cat.id!)"
            >
              <template #prepend>
                <span v-if="editing" class="grip" title="Drag to reorder" @pointerdown="startDrag($event, cat.id!)">
                  <v-icon icon="mdi-drag-vertical" size="18" />
                </span>
                <span class="mark">
                  <v-menu v-if="editing" location="bottom start">
                    <template #activator="{ props: colorProps }">
                      <button
                        v-bind="colorProps"
                        type="button"
                        class="filter-dot filter-dot--pick"
                        title="Change color"
                        :style="{ backgroundColor: colorOf(cat) }"
                      />
                    </template>
                    <v-card class="swatches" rounded="lg">
                      <button
                        v-for="swatch in CATEGORY_SWATCHES"
                        :key="swatch"
                        type="button"
                        class="swatch"
                        :style="{ backgroundColor: swatch }"
                        @click="emit('update-category', cat, { color: swatch })"
                      >
                        <v-icon v-if="colorOf(cat) === swatch" icon="mdi-check" size="14" color="white" />
                      </button>
                    </v-card>
                  </v-menu>
                  <span v-else class="filter-dot" :style="{ backgroundColor: colorOf(cat) }" />
                </span>
              </template>
              <input
                v-if="editing"
                class="name-input"
                :value="cat.title"
                aria-label="Category name"
                @keydown.enter="($event.target as HTMLInputElement).blur()"
                @blur="rename(cat, ($event.target as HTMLInputElement).value)"
              />
              <v-list-item-title v-else>{{ cat.title }}</v-list-item-title>
              <template #append>
                <v-btn
                  v-if="editing"
                  icon="mdi-delete-outline"
                  variant="text"
                  size="x-small"
                  title="Delete category"
                  @click="emit('delete-category', cat.id!)"
                />
                <span v-else class="filter-count">{{ counts[cat.id!] }}</span>
              </template>
            </v-list-item>
          </div>

          <div v-if="adding" class="new-row">
            <span class="mark"><span class="filter-dot" :style="{ backgroundColor: nextColor }" /></span>
            <input
              ref="newInput"
              v-model="newTitle"
              class="name-input"
              placeholder="Category name"
              @keydown.enter="add"
              @keydown.esc.stop="adding = false"
              @blur="add"
            />
          </div>
          <v-list-item v-else class="new-item" @click="startAdding">
            <template #prepend>
              <span class="mark"><v-icon icon="mdi-plus" size="18" /></span>
            </template>
            <v-list-item-title>New category</v-list-item-title>
          </v-list-item>
        </v-list>
      </v-card>
    </component>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useDisplay } from 'vuetify'
import { VBottomSheet } from 'vuetify/components/VBottomSheet'
import { VMenu } from 'vuetify/components/VMenu'
import type { Category } from '@/database/types'
import { CATEGORY_SWATCHES, DEFAULT_CATEGORY_COLOR, swatchFor } from '@/utils/categoryColors'
import type { CollectionFilter, FilterOption } from '../filters'

const { xs } = useDisplay()

const selected = defineModel<CollectionFilter>({ required: true })

const props = defineProps<{
  options: FilterOption[]
  counts: Record<string, number>
  categories: Category[]
}>()

const emit = defineEmits<{
  'add-category': [title: string]
  'update-category': [category: Category, changes: Partial<Category>]
  'reorder-categories': [ids: string[]]
  'delete-category': [id: string]
}>()

// All / Starred / Uncategorized first; the categories below their own heading.
const BUILT_IN = new Set(['all', 'starred', 'none'])
const isCategory = (value: CollectionFilter) => !BUILT_IN.has(value)
const builtIns = computed(() => props.options.filter(o => !isCategory(o.value)))
const colorOf = (cat: Category) => cat.color || DEFAULT_CATEGORY_COLOR

const sheet = ref(false)
const trigger = ref<HTMLElement | null>(null)
const active = computed(() => props.options.find(o => o.value === selected.value))
const pick = (value: CollectionFilter) => {
  selected.value = value
  sheet.value = false
}

// --- editing --------------------------------------------------------------

const editing = ref(false)
watch(sheet, open => {
  if (!open) {
    editing.value = false
    adding.value = false
  }
})

const rename = (cat: Category, value: string) => {
  const title = value.trim()
  if (title && title !== cat.title) emit('update-category', cat, { title })
}

// --- adding ---------------------------------------------------------------

const adding = ref(false)
const newTitle = ref('')
const newInput = ref<HTMLInputElement | null>(null)
const nextColor = computed(() => swatchFor(props.categories.length))

const startAdding = async () => {
  newTitle.value = ''
  adding.value = true
  await nextTick()
  newInput.value?.focus()
}

// Enter and the blur that follows both land here; only the first adds.
const add = () => {
  if (!adding.value) return
  adding.value = false
  const title = newTitle.value.trim()
  if (title) emit('add-category', title)
}

// --- dragging -------------------------------------------------------------
// The grip works with mouse and touch alike: while it's held the rows reorder
// live under the pointer, and letting go stores the new order.

const rowsEl = ref<HTMLElement | null>(null)
const dragId = ref<string | null>(null)
const draft = ref<string[] | null>(null)

const shown = computed(() => {
  if (!draft.value) return props.categories
  const byId = new Map(props.categories.map(c => [c.id, c]))
  return draft.value.map(id => byId.get(id)!).filter(Boolean)
})

const onMove = (event: PointerEvent) => {
  if (!dragId.value || !draft.value || !rowsEl.value) return
  const rows = [...rowsEl.value.querySelectorAll<HTMLElement>('[data-cat-id]')]
  // The row whose middle the pointer is above: that's where the dragged one goes.
  let to = rows.findIndex(r => {
    const box = r.getBoundingClientRect()
    return event.clientY < box.top + box.height / 2
  })
  if (to < 0) to = rows.length
  const from = draft.value.indexOf(dragId.value)
  if (to > from) to--
  if (to === from) return
  const next = [...draft.value]
  next.splice(from, 1)
  next.splice(to, 0, dragId.value)
  draft.value = next
}

const stopDrag = () => {
  window.removeEventListener('pointermove', onMove)
  window.removeEventListener('pointerup', onUp)
  window.removeEventListener('pointercancel', stopDrag)
  dragId.value = null
  draft.value = null
}

const onUp = () => {
  const ids = draft.value
  const before = props.categories.map(c => c.id!)
  stopDrag()
  if (ids && ids.some((id, i) => id !== before[i])) emit('reorder-categories', ids)
}

const startDrag = (event: PointerEvent, id: string) => {
  if (event.button !== 0 || dragId.value) return
  event.preventDefault()
  event.stopPropagation()
  dragId.value = id
  draft.value = props.categories.map(c => c.id!)
  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', onUp)
  window.addEventListener('pointercancel', stopDrag)
}

onBeforeUnmount(stopDrag)
</script>

<style scoped>
.filter-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex-shrink: 0;
}

.filter-select {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 16px;
}

@media (max-width: 599.98px) {
  .filter-select {
    margin-bottom: 8px;
    padding-inline: 16px;
  }
}

.filter-trigger:hover {
  background: rgba(var(--v-theme-on-surface), 0.11);
}

/* As a menu (wider screens) it's a dropdown, not a sheet. */
.filter-sheet.filter-sheet--menu {
  border-radius: 10px !important;
}

.filter-trigger {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 34px;
  padding: 0 8px 0 12px;
  border-radius: 999px;
  background: rgba(var(--v-theme-on-surface), 0.07);
  color: rgb(var(--v-theme-on-surface));
  font: inherit;
  font-size: 0.875rem;
  font-weight: 500;
  cursor: pointer;
}

.filter-trigger__label {
  max-width: 55vw;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.filter-shown {
  font-size: 0.8rem;
  color: rgba(var(--v-theme-on-surface), 0.5);
}

.filter-sheet {
  max-height: 70vh;
  overflow-y: auto;
  border-radius: 16px 16px 0 0 !important;
}

/* Every row's leading mark sits in the same box, so the names line up. */
.mark {
  width: 18px;
  margin-right: 14px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.filter-sheet .filter-dot {
  width: 10px;
  height: 10px;
}

.filter-dot--pick {
  width: 14px !important;
  height: 14px !important;
  padding: 0;
  border: none;
  cursor: pointer;
  box-shadow: 0 0 0 2px rgba(var(--v-theme-on-surface), 0.15);
}

.filter-count {
  margin-left: 7px;
  font-size: 0.75em;
  font-variant-numeric: tabular-nums;
  opacity: 0.55;
}

.section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin: 10px 0 2px;
  padding: 8px 8px 0 12px;
  border-top: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
  font-size: 0.72rem;
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: rgba(var(--v-theme-on-surface), 0.5);
}

.section-head__btn {
  padding: 2px 8px;
  border-radius: 6px;
  font-size: 0.8rem;
  font-weight: 600;
  letter-spacing: 0;
  text-transform: none;
  color: rgb(var(--v-theme-primary));
  cursor: pointer;
}

.section-head__btn:hover {
  background: rgba(var(--v-theme-on-surface), 0.07);
}

.grip {
  display: inline-flex;
  margin: 0 4px 0 -6px;
  cursor: grab;
  touch-action: none;
  color: rgba(var(--v-theme-on-surface), 0.45);
}

.cat-row--dragged {
  background: rgba(var(--v-theme-on-surface), 0.08);
}

.name-input {
  width: 100%;
  min-width: 0;
  padding: 4px 6px;
  margin-left: -6px;
  border-radius: 6px;
  font: inherit;
  color: inherit;
  outline: none;
}

.name-input:focus {
  background: rgba(var(--v-theme-on-surface), 0.07);
}

.new-row {
  display: flex;
  align-items: center;
  min-height: 44px;
  padding: 0 16px;
}

.new-item {
  color: rgba(var(--v-theme-on-surface), 0.6);
}

.swatches {
  display: grid;
  grid-template-columns: repeat(4, 28px);
  gap: 10px;
  padding: 12px;
}

.swatch {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  border: none;
  padding: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: transform 0.12s ease;
}

.swatch:hover {
  transform: scale(1.1);
}
</style>
