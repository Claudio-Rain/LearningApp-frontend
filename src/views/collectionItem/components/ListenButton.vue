<template>
  <!-- Listen to the whole collection hands-free: one button. Idle it's the
       headphones; while the collection plays it shows ⏸ and which card (3/16),
       with a thin progress line, and tapping it pauses / resumes. To jump, pick
       a card in the list; the lock screen and headphones can skip too. -->
  <button
    v-if="active"
    type="button"
    class="listen"
    :title="`${player.playing ? 'Pause' : 'Resume'}: ${items[player.index]?.title ?? ''}`"
    @click="toggle"
  >
    <v-icon :icon="player.playing ? 'mdi-pause' : 'mdi-play'" size="16" />
    <span class="listen__count">{{ player.index + 1 }}/{{ items.length }}</span>
    <span class="listen__fill" :style="{ width: `${progress * 100}%` }" />
  </button>
  <v-btn
    v-else
    icon="mdi-headphones"
    variant="text"
    size="small"
    title="Listen to the whole collection"
    class="quiet-btn"
    @click="start(0)"
  />
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { LearningItem } from '@/database/types'
import { player, playQueue, toggle } from '@/utils/audioPlayer'

const props = defineProps<{ id: string; items: LearningItem[]; title: string; onCurrent?: (item: LearningItem) => void }>()

const active = computed(() => player.queue?.id === props.id)
const progress = computed(() => (player.duration ? player.current / player.duration : 0))

const start = (i: number, autoplay = true) =>
  playQueue({ id: props.id, items: props.items, title: props.title, onCurrent: props.onCurrent }, i, autoplay)

/** Picking a card in the list while listening carries on from that card; paused, it
 *  only moves there and waits for ▶ (choosing a card never starts sound by itself). */
const jumpTo = (item: LearningItem) => {
  const i = props.items.findIndex(x => x.id === item.id)
  if (active.value && i >= 0 && i !== player.index) start(i, player.playing)
}

defineExpose({ jumpTo })
</script>

<style scoped>
.listen {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 30px;
  margin: 0 4px;
  padding: 0 10px 0 8px;
  border-radius: 999px;
  border: 1px solid rgba(122, 162, 247, 0.35);
  background: rgba(122, 162, 247, 0.1);
  color: #7aa2f7;
  overflow: hidden;
  cursor: pointer;
}

.listen__count {
  font-size: 0.8rem;
  font-variant-numeric: tabular-nums;
}

.listen__fill {
  position: absolute;
  left: 0;
  bottom: 0;
  height: 2px;
  background: #7aa2f7;
  transition: width 0.25s linear;
}

.quiet-btn {
  color: rgba(var(--v-theme-on-surface), 0.6);
}
</style>
