<!-- CollectionMultiSelect.vue -->
<!--
  Picks collections out of a library of hundreds. The field shows the choice as
  a few chips; tapping it opens a picker (full screen on a phone) where
  categories and collections fold, rows are large enough to tap, titles wrap
  instead of being cut, and a search narrows the tree. Changes are applied in
  one go with Apply, so the page behind doesn't recompute on every tick.
-->
<template>
  <div class="cms" :class="{ 'cms--disabled': disabled }">
    <div
      class="cms-field"
      :class="[`cms-field--${density}`, { 'cms-field--filled': summary.length > 0 }]"
      role="button"
      :tabindex="disabled ? -1 : 0"
      :aria-label="label"
      @click="openPicker"
      @keydown.enter.prevent="openPicker"
      @keydown.space.prevent="openPicker"
    >
      <div class="cms-body">
      <span class="cms-label">{{ label }}</span>
      <div v-if="summary.length" class="cms-chips">
        <v-chip
          v-for="chip in summary.slice(0, maxChips)"
          :key="chip.key"
          size="small"
          closable
          class="cms-chip"
          @click.stop="openPicker"
          @click:close="removeChip(chip)"
        >
          <span v-if="chip.color" class="cms-dot" :style="{ background: chip.color }" />
          {{ chip.title }}
        </v-chip>
        <span v-if="summary.length > maxChips" class="cms-more">+{{ summary.length - maxChips }}</span>
      </div>
      </div>
      <v-icon class="cms-caret" size="20">mdi-chevron-down</v-icon>
      <v-progress-linear v-if="loading" class="cms-loading" indeterminate height="2" color="primary" />
    </div>

    <v-dialog v-model="open" :fullscreen="mobile" max-width="560" scrollable>
      <v-card class="picker">
        <div class="picker-head">
          <span class="picker-title">{{ label }}</span>
          <v-btn icon="mdi-close" variant="text" size="small" title="Cancel" @click="open = false" />
        </div>

        <div class="picker-search">
          <v-text-field
            v-model="query"
            placeholder="Search collections"
            prepend-inner-icon="mdi-magnify"
            variant="solo-filled"
            flat
            density="compact"
            hide-details
            clearable
            autocomplete="off"
            :autofocus="!mobile"
          />
        </div>

        <v-card-text class="picker-body">
          <button v-if="!query" type="button" class="row row--all" @click="toggleAll">
            <v-checkbox-btn :model-value="allState === 'all'" :indeterminate="allState === 'some'" color="primary" readonly density="compact" />
            <span class="row-title">All collections</span>
          </button>

          <template v-for="row in rows" :key="row.key">
            <!-- Category: the chevron folds it, the rest of the row picks it whole. -->
            <div v-if="row.kind === 'group'" class="row row--group">
              <button type="button" class="row-main" @click="toggleCategory(row.group.key)">
                <v-checkbox-btn
                  :model-value="categoryState(row.group) === 'all'"
                  :indeterminate="categoryState(row.group) === 'some'"
                  color="primary"
                  readonly
                  density="compact"
                />
                <span v-if="row.group.color" class="cms-dot cms-dot--lg" :style="{ background: row.group.color }" />
                <span class="row-title">{{ row.group.title }}</span>
                <span class="row-meta">{{ groupMeta(row.group) }}</span>
              </button>
              <button
                type="button"
                class="fold"
                :aria-label="row.open ? 'Collapse' : 'Expand'"
                @click="toggleFold(groupFolds, row.group.key)"
              >
                <v-icon size="22" :class="{ 'fold-open': row.open }">mdi-chevron-down</v-icon>
              </button>
            </div>

            <div v-else class="row row--col" :style="{ paddingInlineStart: `${indent(row.depth)}px` }">
              <button type="button" class="row-main" @click="toggleCollection(row.id)">
                <v-checkbox-btn
                  :model-value="draftSet.has(row.id) || viaParent(row.id)"
                  :class="{ 'via-parent': !draftSet.has(row.id) && viaParent(row.id) }"
                  color="primary"
                  readonly
                  density="compact"
                />
                <span class="row-title" :class="{ 'row-title--top': row.depth === 0 }">{{ row.title }}</span>
                <span v-if="row.childCount" class="row-meta">{{ row.childCount }}</span>
              </button>
              <button
                v-if="row.childCount && !query"
                type="button"
                class="fold"
                :aria-label="row.open ? 'Collapse' : 'Expand'"
                @click="toggleFold(colFolds, row.id)"
              >
                <v-icon size="22" :class="{ 'fold-open': row.open }">mdi-chevron-down</v-icon>
              </button>
            </div>
          </template>

          <div v-if="!rows.length" class="picker-empty">No collections match “{{ query }}”</div>
        </v-card-text>

        <div class="picker-foot">
          <v-btn variant="text" :disabled="!draft.length" @click="draft = []">Clear</v-btn>
          <v-spacer />
          <v-btn color="primary" variant="flat" @click="apply">
            Apply{{ draft.length ? ` (${draft.length})` : '' }}
          </v-btn>
        </div>
      </v-card>
    </v-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { useDisplay } from 'vuetify'
import type { Category } from '../../database'
import { parentsOf } from '@/utils/subCollections'

type PickableCollection = {
  id: string
  title: string
  categoryId?: string | null
  parentId?: string | null
  order?: number
}

const props = withDefaults(defineProps<{
  modelValue: string[]
  collections: PickableCollection[]
  categories: Category[]
  label: string
  loading?: boolean
  disabled?: boolean
  density?: 'default' | 'comfortable' | 'compact'
}>(), {
  loading: false,
  disabled: false,
  density: 'comfortable',
})

const emit = defineEmits<{
  (e: 'update:modelValue', value: string[]): void
}>()

const { smAndDown } = useDisplay()
const mobile = computed(() => smAndDown.value)
const maxChips = computed(() => (mobile.value ? 2 : 4))

const UNCATEGORIZED_KEY = '__uncategorized'

// --- The tree --------------------------------------------------------------------

type Group = { key: string; title: string; color?: string; top: string[] }

const parents = computed(() => parentsOf(props.collections))
const byId = computed(() => new Map(props.collections.map(c => [c.id, c])))

// Same order as the collections list: the dragged order, then by title.
const byOrder = (a: PickableCollection, b: PickableCollection) =>
  (a.order ?? Infinity) - (b.order ?? Infinity) || a.title.localeCompare(b.title)

const childrenOf = computed(() => {
  const map = new Map<string | undefined, string[]>()
  for (const col of [...props.collections].sort(byOrder)) {
    const parent = parents.value.get(col.id)
    map.set(parent, [...(map.get(parent) ?? []), col.id])
  }
  return map
})

/** Every collection under `id`, at any depth. */
function descendants(id: string): string[] {
  const out: string[] = []
  const walk = (c: string) => (childrenOf.value.get(c) ?? []).forEach(k => { out.push(k); walk(k) })
  walk(id)
  return out
}

// A sub-collection has no category of its own: it sits under its top-level
// collection, in that collection's category.
const groups = computed<Group[]>(() => {
  const map = new Map<string, Group>()
  for (const id of childrenOf.value.get(undefined) ?? []) {
    const key = byId.value.get(id)?.categoryId ?? UNCATEGORIZED_KEY
    let group = map.get(key)
    if (!group) {
      const cat = key === UNCATEGORIZED_KEY ? undefined : props.categories.find(c => c.id === key)
      group = { key, title: cat?.title ?? 'Uncategorized', color: cat?.color, top: [] }
      map.set(key, group)
    }
    group.top.push(id)
  }
  // Categories in the order they arrive (getCategories sorts them the way the user
  // dragged them, so this matches the categories panel), uncategorized last.
  const rank = new Map(props.categories.map((c, i) => [c.id, i]))
  const at = (g: Group) => (g.key === UNCATEGORIZED_KEY ? 1e9 + 1 : rank.get(g.key) ?? 1e9)
  return [...map.values()].sort((a, b) => at(a) - at(b) || a.title.localeCompare(b.title))
})

// With a single group (or no categories at all) headers are pure noise.
const grouped = computed(() => groups.value.length > 1)

// --- Picker state --------------------------------------------------------------

const open = ref(false)
const query = ref<string | null>('')
const draft = ref<string[]>([])
const draftSet = computed(() => new Set(draft.value))

// Folded by default, so the picker opens on a short list of categories.
const groupFolds = reactive(new Set<string>())
const colFolds = reactive(new Set<string>())

function openPicker() {
  if (props.disabled) return
  draft.value = [...props.modelValue]
  query.value = ''
  // Unfold the categories that hold the current choice, so it's in view.
  groupFolds.clear()
  colFolds.clear()
  for (const g of groups.value) {
    if (g.top.some(id => draftSet.value.has(id) || descendants(id).some(d => draftSet.value.has(d)))) groupFolds.add(g.key)
  }
  open.value = true
}

function apply() {
  emit('update:modelValue', [...draft.value])
  open.value = false
}

const toggleFold = (set: Set<string>, key: string) => (set.has(key) ? set.delete(key) : set.add(key))

// --- Rows ----------------------------------------------------------------------

type Row =
  | { kind: 'group'; key: string; group: Group; open: boolean }
  | { kind: 'col'; key: string; id: string; title: string; depth: number; childCount: number; open: boolean }

const indent = (depth: number) => 8 + Math.min(depth, 4) * 22 + (grouped.value ? 22 : 0)

// While searching: the collections that match, plus their parents so each
// stays in context; everything unfolded.
const matches = computed<Set<string> | null>(() => {
  const q = (query.value ?? '').trim().toLowerCase()
  if (!q) return null
  const shown = new Set<string>()
  for (const col of props.collections) {
    if (!col.title.toLowerCase().includes(q)) continue
    shown.add(col.id)
    for (let p = parents.value.get(col.id); p && !shown.has(p); p = parents.value.get(p)) shown.add(p)
  }
  return shown
})

const rows = computed<Row[]>(() => {
  const out: Row[] = []
  const shown = matches.value
  const place = (id: string, depth: number) => {
    if (shown && !shown.has(id)) return
    const kids = childrenOf.value.get(id) ?? []
    const isOpen = !!shown || colFolds.has(id)
    out.push({ kind: 'col', key: id, id, title: byId.value.get(id)?.title ?? id, depth, childCount: kids.length, open: isOpen })
    if (isOpen) kids.forEach(k => place(k, depth + 1))
  }
  for (const g of groups.value) {
    if (shown && !g.top.some(id => shown.has(id))) continue
    const isOpen = !grouped.value || !!shown || groupFolds.has(g.key)
    if (grouped.value) out.push({ kind: 'group', key: `group:${g.key}`, group: g, open: isOpen })
    if (isOpen) g.top.forEach(id => place(id, 0))
  }
  return out
})

// --- Selection -----------------------------------------------------------------

/** Inside a chosen collection (at any depth), so already included with it. */
function viaParent(id: string): boolean {
  const seen = new Set([id])
  for (let p = parents.value.get(id); p && !seen.has(p); p = parents.value.get(p)) {
    if (draftSet.value.has(p)) return true
    seen.add(p)
  }
  return false
}

function toggleCollection(id: string) {
  const next = new Set(draft.value)
  if (next.has(id)) next.delete(id)
  else {
    next.add(id)
    // Choosing a collection already brings everything inside it.
    descendants(id).forEach(d => next.delete(d))
  }
  draft.value = [...next]
}

const groupIds = (g: Group) => g.top.flatMap(id => [id, ...descendants(id)])

// A category is fully chosen when all its top-level collections are; partly
// when anything in it is.
function categoryState(g: Group): 'all' | 'some' | 'none' {
  if (g.top.every(id => draftSet.value.has(id))) return 'all'
  return groupIds(g).some(id => draftSet.value.has(id)) ? 'some' : 'none'
}

function groupMeta(g: Group): string {
  const picked = groupIds(g).filter(id => draftSet.value.has(id)).length
  return picked ? `${picked} selected` : String(g.top.length)
}

function toggleCategory(key: string) {
  const g = groups.value.find(x => x.key === key)
  if (!g) return
  const next = new Set(draft.value)
  const wasAll = categoryState(g) === 'all'
  groupIds(g).forEach(id => next.delete(id))
  if (!wasAll) g.top.forEach(id => next.add(id))
  draft.value = [...next]
}

const allState = computed<'all' | 'some' | 'none'>(() => {
  const top = childrenOf.value.get(undefined) ?? []
  if (top.length && top.every(id => draftSet.value.has(id))) return 'all'
  return draft.value.length ? 'some' : 'none'
})

function toggleAll() {
  draft.value = allState.value === 'all' ? [] : [...(childrenOf.value.get(undefined) ?? [])]
}

// --- Field summary -------------------------------------------------------------

type SummaryChip = { key: string; title: string; color?: string; ids: string[] }

/**
 * What the field shows: one chip for a fully chosen category (or "All
 * collections" when every one is), then one per collection chosen on its own.
 */
const summary = computed<SummaryChip[]>(() => {
  const selected = new Set(props.modelValue)
  const full = groups.value.filter(g => g.top.length && g.top.every(id => selected.has(id)))
  if (full.length && full.length === groups.value.length) {
    return [{ key: '__all', title: 'All collections', ids: [...props.modelValue] }]
  }
  const chips: SummaryChip[] = []
  const covered = new Set<string>()
  for (const g of full) {
    const ids = groupIds(g)
    chips.push({ key: `group:${g.key}`, title: g.title, color: g.color, ids })
    ids.forEach(id => covered.add(id))
  }
  for (const id of props.modelValue) {
    if (!covered.has(id)) chips.push({ key: id, title: byId.value.get(id)?.title ?? id, ids: [id] })
  }
  return chips
})

function removeChip(chip: SummaryChip) {
  const drop = new Set(chip.ids)
  emit('update:modelValue', props.modelValue.filter(id => !drop.has(id)))
}
</script>

<style scoped>
.cms {
  position: relative;
  min-width: 0;
}

.cms--disabled {
  opacity: 0.5;
  pointer-events: none;
}

/* --- The field: an outlined box with the label on its border --------------- */

.cms-field {
  position: relative;
  display: flex;
  align-items: center;
  gap: 6px;
  min-height: 48px;
  padding: 6px 8px 6px 14px;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.38);
  border-radius: 6px;
  cursor: pointer;
  transition: border-color 0.15s;
}

.cms-field--compact {
  min-height: 40px;
  padding-top: 4px;
  padding-bottom: 4px;
}

.cms-field--default {
  min-height: 56px;
}

.cms-field:hover {
  border-color: rgba(var(--v-theme-on-surface), 0.75);
}

.cms-field:focus-visible {
  outline: none;
  border-color: rgb(var(--v-theme-primary));
  box-shadow: inset 0 0 0 1px rgb(var(--v-theme-primary));
}

.cms-body {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

/* The placeholder while empty; a small caption above the chips once filled. */
.cms-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 1rem;
  color: rgba(var(--v-theme-on-surface), 0.7);
}

.cms-field--filled .cms-label {
  font-size: 0.72rem;
  line-height: 1.2;
  letter-spacing: 0.02em;
}

.cms-chips {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
  min-width: 0;
}

.cms-chip {
  max-width: 100%;
}

.cms-chip :deep(.v-chip__content) {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cms-more {
  font-size: 0.85rem;
  font-weight: 600;
  color: rgba(var(--v-theme-on-surface), 0.7);
  padding: 0 4px;
}

.cms-caret {
  flex-shrink: 0;
  color: rgba(var(--v-theme-on-surface), 0.6);
}

.cms-loading {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
}

.cms-dot {
  display: inline-block;
  flex-shrink: 0;
  width: 8px;
  height: 8px;
  margin-right: 6px;
  border-radius: 50%;
}

.cms-dot--lg {
  width: 10px;
  height: 10px;
  margin-right: 2px;
}

/* --- The picker ----------------------------------------------------------- */

.picker {
  display: flex;
  flex-direction: column;
}

.picker-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 8px 4px 20px;
}

.picker-title {
  font-size: 1.1rem;
  font-weight: 600;
}

.picker-search {
  padding: 4px 16px 8px;
}

.picker-body {
  padding: 0 8px 8px !important;
}

.picker-empty {
  padding: 24px 16px;
  text-align: center;
  color: rgba(var(--v-theme-on-surface), 0.7);
}

.picker-foot {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 16px calc(10px + env(safe-area-inset-bottom));
  border-top: 1px solid rgba(var(--v-theme-on-surface), 0.1);
}

/* Rows: the whole row is the tap target; the chevron is its own. */
.row {
  display: flex;
  align-items: stretch;
  border-radius: 8px;
}

.row--all {
  width: 100%;
  align-items: center;
  gap: 8px;
  min-height: 48px;
  padding: 0 8px;
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.08);
  border-radius: 0;
  margin-bottom: 4px;
  text-align: left;
  font-weight: 600;
}

.row--group {
  margin-top: 2px;
}

.row-main {
  display: flex;
  flex: 1;
  align-items: center;
  gap: 8px;
  min-width: 0;
  min-height: 46px;
  padding: 6px 8px;
  border-radius: 8px;
  text-align: left;
  color: rgba(var(--v-theme-on-surface), 0.9);
}

.row--group .row-main {
  min-height: 50px;
  font-weight: 600;
}

.row-main:hover,
.row--all:hover,
.fold:hover {
  background: rgba(var(--v-theme-on-surface), 0.06);
}

.row-title {
  flex: 1;
  min-width: 0;
  font-size: 0.98rem;
  line-height: 1.3;
  overflow-wrap: anywhere;
}

.row--col .row-title {
  font-weight: 400;
}

.row--col .row-title--top {
  font-weight: 500;
}

.row-meta {
  flex-shrink: 0;
  font-size: 0.82rem;
  font-weight: 500;
  color: rgba(var(--v-theme-on-surface), 0.6);
  font-variant-numeric: tabular-nums;
}

.fold {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  width: 44px;
  border-radius: 8px;
  color: rgba(var(--v-theme-on-surface), 0.65);
}

.fold .v-icon {
  transform: rotate(-90deg);
  transition: transform 0.15s;
}

.fold .fold-open {
  transform: none;
}

/* Ticked because a parent is chosen, not chosen itself: shown fainter. */
.via-parent {
  opacity: 0.45;
}
</style>
