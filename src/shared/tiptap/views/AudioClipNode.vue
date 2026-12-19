<template>
  <!-- The card's spoken version, kept small so it doesn't get in the way of
       reading: a pill with play/pause and the time. Once it plays, a short line
       beside it shows how far it got (click it to jump). It uses the app's one
       player (audioPlayer.ts), so it also shows when the collection's Listen
       reaches this card, and starting it stops anything else playing. -->
  <node-view-wrapper class="aclip-row" contenteditable="false">
    <!-- Clicks on the pill stay here: a flashcard flips on any click. -->
    <span class="aclip" :class="{ 'aclip--on': mine }" @click.stop>
      <button type="button" class="aclip__btn" :title="mine && player.playing ? 'Pause' : 'Listen'" @click="playClip(src)">
        <v-icon :icon="mine && player.playing ? 'mdi-pause' : 'mdi-volume-high'" size="16" />
        <span class="aclip__time">{{ fmt(mine ? player.current : clipSeconds(src)) }}</span>
      </button>
      <span v-if="mine" class="aclip__track" @pointerdown="onSeek">
        <span class="aclip__fill" :style="{ width: `${progress * 100}%` }" />
      </span>
    </span>
  </node-view-wrapper>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount } from 'vue'
import { NodeViewWrapper, nodeViewProps } from '@tiptap/vue-3'
import { clipSeconds, player, playClip, seek, stop } from '@/utils/audioPlayer'

const props = defineProps(nodeViewProps)

const src = computed(() => (props.node.attrs.src as string) ?? '')
const mine = computed(() => !!src.value && player.src === src.value)
const progress = computed(() => (player.duration ? player.current / player.duration : 0))

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

// Leaving the card ends its clip (a collection playing in a row carries on).
onBeforeUnmount(() => {
  if (mine.value && !player.queue) stop()
})

const onSeek = (e: PointerEvent) => {
  const box = (e.currentTarget as HTMLElement).getBoundingClientRect()
  seek(Math.min(1, Math.max(0, (e.clientX - box.left) / box.width)))
}
</script>

<style scoped>
.aclip-row {
  margin: 0 0 0.75rem;
  user-select: none;
}

.aclip {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 2px;
  border-radius: 999px;
  border: 1px solid rgba(122, 162, 247, 0.3);
  transition: background 0.15s ease;
}

.aclip--on {
  background: rgba(122, 162, 247, 0.1);
  padding-right: 10px;
}

.aclip__btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 26px;
  padding: 0 10px 0 8px;
  border-radius: 999px;
  color: #7aa2f7;
  font-size: 0.8rem;
  font-variant-numeric: tabular-nums;
  cursor: pointer;
}

.aclip__btn:hover {
  background: rgba(122, 162, 247, 0.12);
}

.aclip__track {
  position: relative;
  width: 140px;
  height: 4px;
  border-radius: 2px;
  background: rgba(var(--v-theme-on-surface), 0.15);
  cursor: pointer;
}

.aclip__fill {
  position: absolute;
  inset: 0 auto 0 0;
  border-radius: 2px;
  background: #7aa2f7;
}
</style>
