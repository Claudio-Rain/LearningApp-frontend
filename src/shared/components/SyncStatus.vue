<template>
  <!-- Where the Pull button was: the app syncs by itself, so this only says
       how it's going. A click offers "sync now" and the full download, for
       the rare time this device's copy looks wrong. -->
  <v-menu location="bottom end">
    <template #activator="{ props: menuProps }">
      <button v-bind="menuProps" type="button" class="sync-status" :title="label">
        <v-progress-circular v-if="busy" indeterminate size="14" width="2" />
        <v-icon v-else :icon="icon" size="16" />
        <span class="sync-status__text">{{ label }}</span>
      </button>
    </template>
    <v-list density="compact" min-width="240">
      <v-list-item prepend-icon="mdi-sync" title="Sync now" :disabled="busy || !online" @click="syncNow" />
      <v-list-item
        prepend-icon="mdi-cloud-download-outline"
        title="Download everything again"
        subtitle="If something here looks out of date"
        :disabled="busy || !online"
        @click="resync"
      />
    </v-list>
  </v-menu>
</template>

<script setup lang="ts">
import { useSyncStatus } from '@/shared/composables/useSyncStatus'

const { label, icon, busy, online, syncNow, resync } = useSyncStatus()
</script>

<style scoped>
.sync-status {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px;
  border-radius: 999px;
  font-size: 0.8125rem;
  color: rgba(var(--v-theme-on-surface), 0.8);
  transition: background 0.15s ease;
}

.sync-status:hover {
  background: rgba(var(--v-theme-on-surface), 0.06);
}
</style>
