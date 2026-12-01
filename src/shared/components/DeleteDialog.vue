<template>
  <v-dialog :model-value="!!request" max-width="420" :persistent="busy" @update:model-value="v => !v && cancel()">
    <v-card v-if="request" class="delete-card" rounded="lg">
      <v-card-title class="delete-title">Delete {{ request.name }}?</v-card-title>
      <v-card-text class="pb-2">
        <template v-if="request.details?.length">
          <div class="delete-lead">This also deletes:</div>
          <ul class="delete-list">
            <li v-for="d in request.details" :key="d">{{ d }}</li>
          </ul>
        </template>
        <div v-if="request.note" class="delete-lead mb-2">{{ request.note }}</div>
        <div class="delete-note">This can't be undone.</div>
        <div v-if="busy" class="delete-progress">
          <div class="delete-progress-label">
            <span>{{ progress ? 'Cleaning up this device…' : 'Deleting on the server…' }}</span>
            <span v-if="progress?.total">{{ progress.done }}/{{ progress.total }}</span>
          </div>
          <v-progress-linear
            :indeterminate="!progress?.total"
            :model-value="progress?.total ? (progress.done / progress.total) * 100 : 0"
            color="error"
            rounded
            height="4"
          />
        </div>
        <v-alert v-if="error" type="error" variant="tonal" density="compact" class="mt-3">{{ error }}</v-alert>
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn variant="text" :disabled="busy" @click="cancel">Cancel</v-btn>
        <v-btn color="error" variant="tonal" :loading="busy" @click="confirm">
          {{ error ? 'Try again' : 'Delete' }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>

  <v-snackbar :model-value="!!toast" timeout="3000" location="bottom" @update:model-value="v => !v && (toast = null)">
    <v-icon icon="mdi-check" size="small" class="mr-2" />{{ toast }}
  </v-snackbar>
</template>

<script setup lang="ts">
import { useDeleteDialog } from '@/shared/composables/useDeleteDialog'

const { request, busy, error, toast, progress, confirm, cancel } = useDeleteDialog()
</script>

<style scoped>
.delete-title {
  white-space: normal;
  font-weight: 600;
  line-height: 1.35;
}

.delete-lead,
.delete-note {
  color: rgba(var(--v-theme-on-surface), 0.7);
}

.delete-list {
  margin: 6px 0 10px 20px;
}

.delete-note {
  font-size: 0.85rem;
}

.delete-progress {
  margin-top: 14px;
}

.delete-progress-label {
  display: flex;
  justify-content: space-between;
  font-size: 0.8rem;
  margin-bottom: 6px;
  color: rgba(var(--v-theme-on-surface), 0.7);
  font-variant-numeric: tabular-nums;
}
</style>
