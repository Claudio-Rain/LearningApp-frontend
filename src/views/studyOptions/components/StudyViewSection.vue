<template>
  <div class="mb-4">
    <label class="text-caption font-weight-bold d-block mb-2">Study View Collections</label>
    <CollectionMultiSelect
      v-model="selection"
      :collections="collections"
      :categories="categories"
      label="Collections displayed in Study View"
      :loading="loadingCollections"
    />
    <label class="text-caption font-weight-bold d-block mt-3 mb-2">Card timer</label>
    <DurationFields
      v-model:minutes="timerMinutes"
      v-model:seconds="timerSecondsPart"
    />
    <p class="text-caption text-medium-emphasis mt-1">
      Countdown per card in Study View; the card auto-advances when it runs out.
      Minimum {{ MIN_STUDY_TIMER_SECONDS }} seconds — saving as {{ totalTimerSeconds }}s.
    </p>
    <v-switch
      v-model="idlePresentationEnabled"
      color="primary"
      density="compact"
      hide-details
      class="mt-3"
      :label="`Present cards after ${IDLE_PRESENT_MS / 60000} minutes idle`"
    />
    <p class="text-caption text-medium-emphasis">
      Opens Study on the deck you studied last and plays it like a screensaver.
      Only on this browser; applies right away.
    </p>
  </div>
</template>

<script setup lang="ts">
import CollectionMultiSelect from '@/shared/components/CollectionMultiSelect.vue'
import DurationFields from './DurationFields.vue'
import { useCollectionCatalog } from '../composables/useCollectionCatalog'
import { useStudyViewForm } from '../composables/useStudyViewForm'
import { MIN_STUDY_TIMER_SECONDS } from '@/shared/composables/useStudyTimer'
import { IDLE_PRESENT_MS, idlePresentationEnabled } from '@/shared/composables/useIdlePresentation'

const { collections, categories, loadingCollections } = useCollectionCatalog()
const { selection, timerMinutes, timerSecondsPart, totalTimerSeconds } = useStudyViewForm()
</script>
