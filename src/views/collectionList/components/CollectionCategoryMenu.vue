<template>
  <v-menu @click.stop>
    <template #activator="{ props: activator }">
      <!-- Plain (phone list): just the dot and the name, as part of the row's details. -->
      <span v-if="plain && current" class="category-plain" v-bind="activator" @click.stop>
        <CategoryMark :category="current" :size="12" />
        <span :class="categoryNameClass(current)">{{ current.title }}</span>
      </span>
      <v-chip
        v-else-if="current"
        :color="current.color"
        variant="tonal"
        size="small"
        class="category-chip"
        v-bind="activator"
        @click.stop
      >
        <CategoryMark :category="current" :size="13" class="mr-1" />
        <span :class="categoryNameClass(current)">{{ current.title }}</span>
        <v-icon icon="mdi-menu-down" size="small" end />
      </v-chip>
      <v-chip
        v-else
        variant="text"
        size="small"
        class="category-chip add-category-chip"
        prepend-icon="mdi-plus"
        v-bind="activator"
        @click.stop
      >
        Category
      </v-chip>
    </template>
    <v-list density="compact" min-width="180">
      <v-list-subheader>Assign category</v-list-subheader>
      <v-list-item
        v-for="cat in categories"
        :key="cat.id"
        :active="current?.id === cat.id"
        @click="emit('assign', cat.id ?? null)"
      >
        <template #prepend>
          <span class="menu-mark"><CategoryMark :category="cat" :size="14" /></span>
        </template>
        <v-list-item-title>{{ cat.title }}</v-list-item-title>
      </v-list-item>
      <v-divider class="my-1" />
      <v-list-item @click="emit('assign', null)">
        <template #prepend>
          <v-icon icon="mdi-close-circle-outline" size="x-small" />
        </template>
        <v-list-item-title>None</v-list-item-title>
      </v-list-item>
    </v-list>
  </v-menu>
</template>

<script setup lang="ts">
import type { Category } from '@/database/types'
import CategoryMark from '@/shared/components/CategoryMark.vue'
import { categoryNameClass } from '@/utils/categoryEffects'

/** The category cell of a collection row: shows its category and reassigns it. */
defineProps<{
  current: Category | undefined
  categories: Category[]
  /** Show the category as plain text instead of a chip. */
  plain?: boolean
}>()

const emit = defineEmits<{ assign: [categoryId: string | null] }>()
</script>

<style scoped>
.category-chip {
  cursor: pointer;
}

.category-plain {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  cursor: pointer;
}

.menu-mark {
  display: inline-flex;
  justify-content: center;
  width: 16px;
  margin-right: 12px;
}

.add-category-chip {
  color: rgba(var(--v-theme-on-surface), 0.4) !important;
}

.add-category-chip:hover {
  color: rgba(var(--v-theme-on-surface), 0.7) !important;
}
</style>
