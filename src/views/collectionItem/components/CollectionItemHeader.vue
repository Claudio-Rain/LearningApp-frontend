<template>
  <!-- The collection's name, then its few actions: Study leads, a + adds an
       item, and the rarer ones (download audio, start over) wait in the ⋯ menu so
       nothing destructive sits in plain sight. -->
  <!-- Where this collection sits (category › chapter), each step a link back. -->
  <nav v-if="crumbs?.length && !compact" class="crumbs" aria-label="Breadcrumb">
    <template v-for="(crumb, i) in crumbs" :key="i">
      <router-link :to="crumb.to" class="crumb" dir="auto">{{ crumb.title }}</router-link>
      <v-icon icon="mdi-chevron-right" size="14" class="crumb-sep" />
    </template>
  </nav>
  <div class="panel-header" :class="{ 'panel-header--under-crumbs': crumbs?.length && !compact }">
    <!-- On a phone just one way back, no path. -->
    <v-btn v-if="compact" icon="mdi-arrow-left" variant="text" size="small" title="Back" class="back-btn" @click="emit('back')" />
    <h2 class="panel-title" dir="auto" :title="title">{{ title }}</h2>
    <div class="header-actions">
      <button type="button" class="study-btn" @click="emit('study')">
        <v-icon icon="mdi-play" size="16" />
        Study
      </button>
      <!-- Listen (ListenButton), when the collection's cards have audio. -->
      <slot name="listen" />
      <v-btn icon="mdi-plus" variant="text" size="small" title="New item" class="quiet-btn" @click="emit('add')" />
      <v-menu location="bottom end">
        <template #activator="{ props: menuProps }">
          <v-btn
            v-bind="menuProps"
            icon="mdi-dots-horizontal"
            variant="text"
            size="small"
            title="More"
            class="quiet-btn"
            :loading="isClearing"
          />
        </template>
        <v-list density="compact" min-width="220">
          <v-list-item
            v-if="canListen"
            prepend-icon="mdi-download"
            title="Download audio"
            subtitle="Every card's audio in one mp3"
            @click="emit('download-audio')"
          />
          <v-list-item
            prepend-icon="mdi-history"
            :title="clearProgress || 'Start over'"
            subtitle="Clear your progress here"
            base-color="error"
            :disabled="isClearing || !canClear"
            @click="emit('clear-history')"
          />
        </v-list>
      </v-menu>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { RouteLocationRaw } from 'vue-router'

defineProps<{
  title?: string
  /** The path above this collection, outermost first. */
  crumbs?: { title: string; to: RouteLocationRaw }[]
  /** Phone: a back arrow instead of the breadcrumb. */
  compact?: boolean
  isClearing: boolean
  clearProgress: string
  canClear: boolean
  canListen?: boolean
}>()

const emit = defineEmits<{
  back: []
  add: []
  study: []
  'download-audio': []
  'clear-history': []
}>()
</script>

<style scoped>
.crumbs {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 2px;
  padding: 12px 12px 0 16px;
  font-size: 0.8rem;
  min-width: 0;
}

.crumb {
  color: rgba(var(--v-theme-on-surface), 0.7);
  text-decoration: none;
  padding: 2px 6px;
  margin-left: -6px;
  border-radius: 6px;
  max-width: 220px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  transition: background-color 0.15s ease, color 0.15s ease;
}

.crumb:hover,
.crumb:focus-visible {
  color: rgb(var(--v-theme-on-surface));
  background: rgba(var(--v-theme-on-surface), 0.07);
}

.crumb-sep {
  color: rgba(var(--v-theme-on-surface), 0.4);
  margin-right: 4px;
}

.back-btn {
  margin-left: -8px;
  color: rgba(var(--v-theme-on-surface), 0.7);
}

.panel-header--under-crumbs {
  padding-top: 2px;
}

.panel-header {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 16px 12px 10px 16px;
  flex-shrink: 0;
}

.panel-title {
  flex: 1;
  min-width: 0;
  margin: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 1.15rem;
  font-weight: 600;
  letter-spacing: -0.01em;
}

.header-actions {
  display: flex;
  align-items: center;
  gap: 2px;
  flex-shrink: 0;
}

/* The page's one call to action: a blue gradient pill with a soft glow that
   warms up under the pointer. */
.study-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 30px;
  margin-right: 6px;
  padding: 0 14px 0 10px;
  border-radius: 999px;
  background: linear-gradient(135deg, #7aa2f7 0%, #5cc8f0 100%);
  color: #0b1220;
  font: inherit;
  font-size: 0.85rem;
  font-weight: 700;
  cursor: pointer;
  box-shadow: 0 0 0 1px rgba(122, 162, 247, 0.35), 0 4px 14px rgba(92, 200, 240, 0.18);
  transition: box-shadow 0.2s ease, transform 0.2s ease, filter 0.2s ease;
}

.study-btn:hover {
  filter: brightness(1.06);
  transform: translateY(-1px);
  box-shadow: 0 0 0 1px rgba(122, 162, 247, 0.5), 0 6px 22px rgba(92, 200, 240, 0.35);
}

.study-btn:active {
  transform: translateY(0);
}

.study-btn:focus-visible {
  outline: 2px solid #5cc8f0;
  outline-offset: 2px;
}

.quiet-btn {
  color: rgba(var(--v-theme-on-surface), 0.6);
}
</style>
