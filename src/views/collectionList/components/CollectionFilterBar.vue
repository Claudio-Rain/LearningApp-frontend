<template>
  <!-- One filter at a time, so one button naming it (a row of chips looked
       multi-select, and on a phone hid the active one off screen). It opens
       every option with its count: a sheet on a phone, a menu elsewhere. -->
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
      v-bind="xs ? {} : { activator: trigger ?? undefined, location: 'bottom start', maxHeight: 480 }"
    >
      <v-card class="filter-sheet" :class="{ 'filter-sheet--menu': !xs }" :min-width="xs ? undefined : 260">
        <v-list density="comfortable" nav>
          <template v-for="opt in options" :key="opt.value">
            <v-divider v-if="opt.value === firstCategory" class="my-1" />
            <v-list-item :active="selected === opt.value" @click="pick(opt.value)">
              <template #prepend>
                <v-icon v-if="opt.value === 'starred'" icon="mdi-star" size="16" :color="opt.color" class="filter-sheet__mark" />
                <span v-else-if="isCategory(opt.value)" class="filter-dot filter-sheet__mark" :style="{ backgroundColor: opt.color }" />
                <span v-else class="filter-sheet__mark" />
              </template>
              <v-list-item-title>{{ opt.label }}</v-list-item-title>
              <template #append>
                <span class="filter-count">{{ counts[opt.value] }}</span>
              </template>
            </v-list-item>
          </template>
        </v-list>
      </v-card>
    </component>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useDisplay } from 'vuetify'
import { VBottomSheet } from 'vuetify/components/VBottomSheet'
import { VMenu } from 'vuetify/components/VMenu'
import type { CollectionFilter, FilterOption } from '../filters'

const { xs } = useDisplay()

const selected = defineModel<CollectionFilter>({ required: true })

const props = defineProps<{
  options: FilterOption[]
  counts: Record<string, number>
}>()

// All / Starred / Uncategorized come first; a divider sets the categories apart.
const BUILT_IN = new Set(['all', 'starred', 'none'])
const isCategory = (value: CollectionFilter) => !BUILT_IN.has(value)
const firstCategory = computed(() => props.options.find(o => isCategory(o.value))?.value)

const sheet = ref(false)
const trigger = ref<HTMLElement | null>(null)
const active = computed(() => props.options.find(o => o.value === selected.value))
const pick = (value: CollectionFilter) => {
  selected.value = value
  sheet.value = false
}
</script>

<style scoped>
.filter-dot {
  width: 8px;
  height: 8px;
  margin-right: 7px;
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

.filter-trigger .filter-dot {
  margin-right: 0;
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

.filter-sheet__mark {
  width: 16px;
  margin-right: 14px;
  display: inline-flex;
  justify-content: center;
}

.filter-sheet .filter-dot {
  width: 10px;
  height: 10px;
  margin-right: 17px;
}

.filter-count {
  margin-left: 7px;
  font-size: 0.75em;
  font-variant-numeric: tabular-nums;
  opacity: 0.55;
}
</style>
