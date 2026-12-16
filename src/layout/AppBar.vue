<template>
  <div>
    <!-- Botón hamburguesa -->
    <v-app-bar v-if="!hidden" flat class="app-bar-gradient" height="60">
      <v-app-bar-nav-icon @click="drawer = !drawer" />
      <v-app-bar-title>
        <span class="toolbar-title" style="cursor: pointer;" @click="router.push({ name: 'collections' })">Learning App</span>
      </v-app-bar-title>

      <v-btn
        :icon="isDark ? 'mdi-weather-night' : 'mdi-weather-sunny'"
        :title="isDark ? 'Switch to light theme' : 'Switch to dark theme'"
        variant="text"
        density="comfortable"
        @click="toggle"
      />
    </v-app-bar>

    <!-- Navigation Drawer -->
    <v-navigation-drawer v-model="drawer" :permanent="permanent" width="220" class="nav-drawer">
      <v-list nav class="px-2">
        <v-list-item :to="{ name: 'collections' }" rounded="lg" class="nav-item my-1">
          <template #prepend>
            <v-icon>mdi-book-open-variant</v-icon>
          </template>
          <v-list-item-title>Collections</v-list-item-title>
        </v-list-item>

        <!-- Always there; where it goes is worked out on the click (see goStudy). -->
        <v-list-item
          :active="route.name === 'study'"
          rounded="lg"
          class="nav-item my-1 study-btn"
          color="primary"
          active-color="primary"
          base-color="primary"
          @click="goStudy"
        >
          <template #prepend>
            <v-icon>mdi-play-circle-outline</v-icon>
          </template>
          <v-list-item-title class="font-weight-bold">Study</v-list-item-title>
          <template #append>
            <kbd class="kbd-key" title="Press Enter anywhere to study">⏎</kbd>
          </template>
        </v-list-item>

        <v-list-subheader class="nav-subheader">Manage</v-list-subheader>

        <v-list-item :to="{ name: 'studyOptions' }" rounded="lg" class="nav-item my-1">
          <template #prepend>
            <v-icon>mdi-cog-outline</v-icon>
          </template>
          <v-list-item-title>Study Options</v-list-item-title>
        </v-list-item>

        <v-list-item :to="{ name: 'bulkInsert' }" rounded="lg" class="nav-item my-1">
          <template #prepend>
            <v-icon>mdi-import</v-icon>
          </template>
          <v-list-item-title>Bulk Insert</v-list-item-title>
        </v-list-item>

        <v-list-item :to="{ name: 'htmlBulkInsert' }" rounded="lg" class="nav-item my-1">
          <template #prepend>
            <v-icon>mdi-language-html5</v-icon>
          </template>
          <v-list-item-title>HTML Bulk Insert</v-list-item-title>
        </v-list-item>
      </v-list>
      <template #append>
        <div class="build-version" :title="BUILD_TIME">Version {{ buildLabel }}</div>
      </template>
    </v-navigation-drawer>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { useDisplay } from 'vuetify'
import { useRouter, useRoute } from 'vue-router'
import { getAllAttemptLogs, getCollections, getLearningItem } from '../database'
import { useStudyViewCollection } from '@/shared/composables/useStudyViewCollection'
import { rememberedStudy } from '@/shared/composables/useIdlePresentation'
import { toCode } from '@/router/shortIds'
import { useAppTheme } from '@/shared/composables/useAppTheme'

const { isDark, toggle } = useAppTheme()

// Which deploy this device runs: compare with the last deploy's time.
const BUILD_TIME = __BUILD_TIME__
const buildLabel = new Date(BUILD_TIME).toLocaleString(undefined, {
  month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
})
const { mobile, smAndDown } = useDisplay()
const router = useRouter()
const route = useRoute()

// A phone reading an item already has a bar with a way back; this one would
// only take a second strip of screen above it.
const hidden = computed(() => smAndDown.value && route.name === 'collectionItemView')

const permanent = computed(() => !mobile.value)
// Closed when the app opens or reloads, on every screen: the ☰ button opens
// it. (On wide screens, once open, it stays beside the page.)
const drawer = ref(false)
const { studyViewCollectionIds } = useStudyViewCollection()

/** The collection studied last, if it still exists. */
const lastStudiedCollectionId = async (): Promise<string | null> => {
  const [logs, collections] = await Promise.all([getAllAttemptLogs(), getCollections()])
  if (!logs.length) return null
  const latestLog = logs.reduce((a, b) => (a.created_at > b.created_at ? a : b))
  // One keyed read, not every item of every collection.
  const item = await getLearningItem(latestLog.learning_item_id)
  return item && collections.some(c => c.id === item.collectionId) ? item.collectionId : null
}

/**
 * Study, deciding where on the click itself, from what's stored right now
 * (working it out once at startup went stale: before the first pull there
 * was nothing to find, and the button stayed lost). The deck Study last had
 * open on this browser first (reopening the app used to jump to an older
 * Study Options pick instead); else the picked study collections; else the
 * one studied last; else Study Options, to pick some.
 */
const goStudy = async () => {
  const remembered = await rememberedStudy()
  if (remembered) return router.push({ name: 'study', params: { id: remembered.map(toCode).join(',') } })
  if (studyViewCollectionIds.value.length) return router.push({ name: 'study' })
  const id = await lastStudiedCollectionId()
  if (id) return router.push({ name: 'study', params: { id } })
  return router.push({ name: 'studyOptions' })
}

const handleKeydown = (e: KeyboardEvent) => {
  if (e.key !== 'Enter') return
  if (route.name === 'study') return
  const tag = (e.target as HTMLElement).tagName
  const isEditable = (e.target as HTMLElement).isContentEditable
  if (tag === 'INPUT' || tag === 'TEXTAREA' || isEditable) return
  goStudy()
}

onMounted(() => {
  window.addEventListener('keydown', handleKeydown)
})

onUnmounted(() => {
  window.removeEventListener('keydown', handleKeydown)
})
</script>

<style scoped>
/* App bar */
/* .app-bar-gradient {
  background-color: #0e76a8 !important;
} */

.toolbar-title {
  font-size: 1.05rem;
  font-weight: 600;
  letter-spacing: -0.01em;
}

/* Drawer */
.nav-drawer {
  border-right: 0px solid rgba(var(--v-border-color), 0.08);
}

/* Lined up with the items' icons, small and quiet. */
.nav-subheader {
  min-height: 28px !important;
  margin-top: 14px;
  padding-inline-start: 12px !important;
  font-size: 0.7rem;
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: rgba(var(--v-theme-on-surface), 0.45);
}

/* Nav items: a calm row, the icon close to its label. */
.nav-item {
  min-height: 38px !important;
  font-size: 0.875rem;
  transition: background-color 0.15s ease;
}

.nav-item :deep(.v-list-item__spacer) {
  width: 14px !important;
}

.nav-item :deep(.v-list-item-title) {
  font-size: 0.875rem;
}

.nav-item:not(.v-list-item--active):hover {
  background: rgba(var(--v-theme-on-surface), 0.05);
}

.study-btn {
  background: rgba(var(--v-theme-primary), 0.1);
}

/* The Enter shortcut, drawn as a small key. */
.kbd-key {
  padding: 0 6px;
  border-radius: 5px;
  font-family: inherit;
  font-size: 0.72rem;
  line-height: 18px;
  color: rgba(var(--v-theme-on-surface), 0.6);
  box-shadow: inset 0 0 0 1px rgba(var(--v-theme-on-surface), 0.2), inset 0 -1px 0 rgba(var(--v-theme-on-surface), 0.2);
}
.build-version {
  padding: 8px 16px 12px;
  font-size: 12px;
  color: rgba(var(--v-theme-on-surface), 0.6);
}
</style>