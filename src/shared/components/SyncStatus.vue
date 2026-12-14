<template>
  <!-- The background sync speaks up only when there's something to say
       (offline, a failed sync, a slow first download), then fades away.
       Fixed at the bottom so it never pushes the page around. The manual
       "Sync now" / "Download everything again" live in the collections ⋯ menu. -->
  <Transition name="sync-notice">
    <div v-if="notice" class="sync-notice" role="status" aria-live="polite">
      <v-progress-circular v-if="!notice.icon" indeterminate size="14" width="2" />
      <v-icon v-else :icon="notice.icon" size="16" />
      <span>{{ notice.text }}</span>
    </div>
  </Transition>
</template>

<script setup lang="ts">
import { useSyncStatus } from '@/shared/composables/useSyncStatus'

const { notice } = useSyncStatus()
</script>

<style scoped>
.sync-notice {
  position: fixed;
  left: 50%;
  bottom: 20px;
  transform: translateX(-50%);
  z-index: 2000;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 6px 14px;
  border-radius: 999px;
  font-size: 0.8125rem;
  color: rgb(var(--v-theme-on-surface));
  background: rgb(var(--v-theme-surface-variant), 0.92);
  background: color-mix(in srgb, rgb(var(--v-theme-surface)) 88%, rgb(var(--v-theme-on-surface)) 12%);
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.25);
  pointer-events: none;
  white-space: nowrap;
  /* The byte count ticks while downloading; same-width digits keep the pill still. */
  font-variant-numeric: tabular-nums;
}

.sync-notice-enter-active,
.sync-notice-leave-active {
  transition: opacity 0.4s ease;
}

.sync-notice-enter-from,
.sync-notice-leave-to {
  opacity: 0;
}
</style>
