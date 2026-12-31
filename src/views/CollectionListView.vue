<template>
  <div class="collections">
    <div class="page-header">
      <div class="page-heading">
        <h1 class="page-title">Collections</h1>
      </div>
      <!-- On a phone: a quiet + and a ⋯ menu, so the big title leads. -->
      <div v-if="xs" class="header-actions header-actions--phone">
        <v-btn variant="text" icon="mdi-plus" title="Add collection" @click="handleAdd" />
        <v-menu location="bottom end">
          <template #activator="{ props: menuProps }">
            <v-btn v-bind="menuProps" variant="text" icon="mdi-dots-horizontal" title="More" />
          </template>
          <v-list density="compact" min-width="200">
            <v-list-item prepend-icon="mdi-chart-line" title="Progress" @click="router.push({ name: 'progress' })" />
            <v-list-item :prepend-icon="syncIcon" title="Sync now" :subtitle="syncLabel" :disabled="syncBusy || !syncOnline" @click="syncNow" />
            <v-list-item prepend-icon="mdi-cloud-download-outline" title="Download everything again" :disabled="syncBusy || !syncOnline" @click="resync" />
          </v-list>
        </v-menu>
      </div>
      <div v-else class="header-actions">
        <v-btn class="header-btn" variant="text" prepend-icon="mdi-chart-line" @click="router.push({ name: 'progress' })">
          Progress
        </v-btn>
        <v-btn class="add-collection-btn" variant="tonal" rounded="lg" @click="handleAdd">
          New collection
        </v-btn>
        <!-- Syncing runs by itself; these are for the rare time one wants it by hand. -->
        <v-menu location="bottom end">
          <template #activator="{ props: menuProps }">
            <v-btn v-bind="menuProps" variant="text" icon="mdi-dots-horizontal" title="More" />
          </template>
          <v-list density="compact" min-width="240">
            <v-list-item :prepend-icon="syncIcon" title="Sync now" :subtitle="syncLabel" :disabled="syncBusy || !syncOnline" @click="syncNow" />
            <v-list-item prepend-icon="mdi-cloud-download-outline" title="Download everything again" :disabled="syncBusy || !syncOnline" @click="resync" />
          </v-list>
        </v-menu>
      </div>
    </div>

    <v-text-field
      v-model="search"
      class="collection-search"
      placeholder="Search collections"
      prepend-inner-icon="mdi-magnify"
      variant="solo-filled"
      flat
      density="compact"
      rounded="lg"
      hide-details
      clearable
    />

    <!-- Shown once everything is read, all at once: drawing it as each part
         arrived made it jump (an empty "No data", then rows, then rings). -->
    <div v-if="ready" class="collections-body">
    <CollectionFilterBar
      v-model="selectedFilter"
      :options="filterOptions"
      :counts="filterCounts"
      :categories="categories"
      @add-category="addCategory"
      @update-category="updateCategory"
      @reorder-categories="reorderCategories"
      @delete-category="handleDeleteCategory"
    />

    <CollectionsTable
      :collections="visible"
      :hide-category="!['all', 'starred'].includes(selectedFilter)"
      :all-collections="collections"
      :categories="categories"
      :progress="tiersByCollection"
      :add-collection-at="addCollectionAt"
      :focus-id="focusId"
      @open="goToCollection"
      @study="goToStudy"
      @rename="handleRename"
      @delete="handleDelete"
      @update="updateCollection"
      @move="moveCollection"
    />
    </div>

    <CollectionListAssistant
      :collections="assistantCollections"
      :scope="scopeLabel"
      :apply-renames="renameCollections"
    />
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, nextTick } from 'vue'
import { markAppReady } from '@/shared/appReady'
import { useRoute, useRouter } from 'vue-router'
import { getLastCollection } from '@/shared/lastCollection'
import { useDisplay } from 'vuetify'
import { useStudyViewCollection } from '@/shared/composables/useStudyViewCollection'
import CollectionListAssistant from '@/views/collectionList/components/CollectionListAssistant.vue'
import type { CollectionSummary } from '@/utils/collectionListAssistant'
import type { Collection } from '@/database/types'
import { syncIfStale } from '@/database'
import { subCollectionsOf } from '@/utils/subCollections'
import { useDeleteDialog } from '@/shared/composables/useDeleteDialog'
import { useSyncChanges } from '@/shared/composables/useSyncChanges'
import { useSyncStatus } from '@/shared/composables/useSyncStatus'
import CollectionFilterBar from './collectionList/components/CollectionFilterBar.vue'
import CollectionsTable from './collectionList/components/CollectionsTable.vue'
import { useCollectionList } from './collectionList/composables/useCollectionList'
import { useCollectionFilter } from './collectionList/composables/useCollectionFilter'
import { useCollectionProgress } from './collectionList/composables/useCollectionProgress'

const router = useRouter()
const route = useRoute()
const { xs } = useDisplay()
const { setStudyViewCollectionIds } = useStudyViewCollection()
const { confirmDelete } = useDeleteDialog()

const {
  collections,
  categories,
  loadCollections,
  loadCategories,
  addCollection,
  addCollectionAt,
  updateCollection,
  renameCollections,
  moveCollection,
  deleteCollection,
  addCategory,
  updateCategory,
  reorderCategories,
  deleteCategory
} = useCollectionList()

const { label: syncLabel, icon: syncIcon, busy: syncBusy, online: syncOnline, syncNow, resync } = useSyncStatus()

const {
  selected: selectedFilter,
  options: filterOptions,
  counts: filterCounts,
  filtered,
  scopeLabel,
  validate: validateFilter
} = useCollectionFilter(collections, categories)

const { tiersByCollection, loadProgress } = useCollectionProgress()

// The search narrows what the filter shows. A sub-collection found without
// its parent is listed with its full path (collectionRows), so it's clear.
const search = ref<string | null>('')
const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
const visible = computed(() => {
  const q = fold(search.value?.trim() ?? '')
  return q ? filtered.value.filter(c => fold(c.title).includes(q)) : filtered.value
})

// The assistant sees the collections the filter shows.
const assistantCollections = computed<CollectionSummary[]>(() => {
  const titles = new Map(categories.value.map(c => [c.id, c.title]))
  return visible.value.map(c => ({
    id: c.id!,
    title: c.title,
    starred: c.starred,
    categoryTitle: c.categoryId ? titles.get(c.categoryId) : undefined,
    itemCount: c.numberOfItems
  }))
})

// With a category's chip selected, the new collection goes in that category,
// so it shows up in the list being looked at.
const handleAdd = async () => {
  const title = prompt('Collection name?')
  if (!title) return
  const inCategory = categories.value.some(c => c.id === selectedFilter.value)
  await addCollection(title, inCategory ? selectedFilter.value : null)
}

const handleRename = async (collection: Collection) => {
  const title = prompt('Edit collection name:', collection.title)
  if (title) await updateCollection(collection, { title })
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

// Deleting takes the sub-collections and all their items too, so say how much.
const handleDelete = async (id: string) => {
  const subIds = subCollectionsOf(id, collections.value)
  const deleted = collections.value.filter(c => c.id === id || subIds.includes(c.id!))
  const itemCount = deleted.reduce((n, c) => n + c.numberOfItems, 0)
  const details = [
    ...(subIds.length ? [plural(subIds.length, 'sub-collection')] : []),
    ...(itemCount ? [plural(itemCount, 'learning item'), 'Their study progress'] : []),
  ]
  await confirmDelete({
    name: `"${deleted.find(c => c.id === id)?.title}"`,
    details,
    run: progress => deleteCollection(id, progress),
  })
}

const handleDeleteCategory = async (id: string) => {
  const title = categories.value.find(c => c.id === id)?.title
  const count = collections.value.filter(c => c.categoryId === id).length
  await confirmDelete({
    name: `the category "${title}"`,
    note: count ? `Its ${plural(count, 'collection')} stay, uncategorized.` : undefined,
    run: async () => {
      await deleteCategory(id)
      if (selectedFilter.value === id) selectedFilter.value = 'all'
    },
  })
}

const goToCollection = (id: string) => {
  router.push({ name: 'collectionView', params: { id } })
}

const goToStudy = (id: string) => {
  setStudyViewCollectionIds([id])
  router.push({ name: 'study', params: { id } })
}

// Coming back from a collection: its row is expanded into view.
// A breadcrumb's category link also picks that category's chip.
const focusId = ref<string | null>(null)

const ready = ref(false)
onMounted(async () => {
  try {
    await loadCategories()
    const category = route.query.category
    if (typeof category === 'string' && categories.value.some(c => c.id === category)) {
      selectedFilter.value = category
      router.replace({ name: 'collections' })
    }
    validateFilter()
    await loadCollections()
    await loadProgress()
    focusId.value = getLastCollection()
  } finally {
    ready.value = true
  }
  await nextTick()
  markAppReady()
  syncIfStale().catch(err => console.error('Background sync failed:', err))
})

// Whatever a background sync brings (study on another device, new or renamed
// collections, the assistant's edits) shows up without a reload.
useSyncChanges(['categories', 'collections', 'learningItems', 'cardProgress', 'excludedItems'], async () => {
  await loadCategories()
  validateFilter()
  await loadCollections()
  await loadProgress()
})
</script>

<style scoped>
.collections {
  padding: 24px;
  /* Room below the table, so the assistant button never covers the last row. */
  padding-bottom: 96px;
  max-width: 1200px;
  margin: 0 auto;
}

.page-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
  margin-bottom: 20px;
}

.page-heading {
  display: flex;
  align-items: baseline;
  gap: 10px;
}

.page-title {
  font-size: 1.6rem;
  font-weight: 600;
  letter-spacing: -0.01em;
  margin: 0;
}

/* Quiet, sentence-case actions; the new-collection button is the one with a fill. */
.header-btn {
  text-transform: none;
  letter-spacing: 0;
  font-weight: 500;
  color: rgba(var(--v-theme-on-surface), 0.7);
}

.header-actions {
  display: flex;
  gap: 4px;
  align-items: center;
  flex-wrap: wrap;
}

/* Quiet and neutral like the other actions, just a bit more present. */
.add-collection-btn {
  margin-left: 4px;
  font-weight: 600;
  letter-spacing: 0;
  text-transform: none;
}

.collection-search {
  max-width: 420px;
  margin-bottom: 12px;
}

/* Phone: Notion-like — a big title, quiet actions, a full-width search, and
   the list running edge to edge below. */
@media (max-width: 599.98px) {
  .collections {
    padding: 16px 0 88px;
  }

  .page-header {
    align-items: center;
    flex-wrap: nowrap;
    gap: 8px;
    margin-bottom: 12px;
    padding-inline: 16px 4px;
  }

  .page-title {
    font-size: 1.75rem;
    font-weight: 700;
    letter-spacing: -0.02em;
  }

  .header-actions--phone {
    flex-wrap: nowrap;
    gap: 0;
    color: rgba(var(--v-theme-on-surface), 0.6);
  }

  .collection-search {
    max-width: none;
    margin: 0 16px 10px;
  }
}
.collections-body {
  animation: body-in 0.2s ease-out;
}

@keyframes body-in {
  from { opacity: 0; }
}

@media (prefers-reduced-motion: reduce) {
  .collections-body { animation: none; }
}
</style>
