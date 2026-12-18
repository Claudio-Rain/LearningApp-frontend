<template>
  <!-- The pad for cards whose answer is worked out (drawPad mode 'math' or 'chem'):
       a typed sheet (MathSheet) and the hand-drawing canvas (DrawPad), switched by
       a labelled switch in the corner. Both stay mounted, so switching keeps what
       was written on each. "Hide" folds it into one small button (to read the
       answer with the whole screen), which brings it back as it was. -->
  <div class="wpad" :class="{ 'wpad--hidden': hidden }" @click.stop>
    <button v-if="hidden" type="button" class="wpad__show" @click="hidden = false">
      <v-icon icon="mdi-chevron-up" size="18" /> Show pad
    </button>
    <div v-show="tab === 'type' && !hidden" class="wpad__sheet">
      <MathSheet :mode="mode" />
    </div>
    <DrawPad v-show="tab === 'draw' && !hidden" class="wpad__draw" hint="work it out here" />
    <div v-show="!hidden" class="wpad__switch">
      <button type="button" :class="{ on: tab === 'type' }" title="Type" @click="show('type')"><v-icon icon="mdi-keyboard-outline" size="16" /> Type</button>
      <button type="button" :class="{ on: tab === 'draw' }" title="Draw" @click="show('draw')"><v-icon icon="mdi-draw" size="16" /> Draw</button>
      <button type="button" title="Hide the pad" @click="hide"><v-icon icon="mdi-chevron-down" size="16" /> Hide</button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import DrawPad from './DrawPad.vue'
import MathSheet from './MathSheet.vue'

defineProps<{ mode: 'math' | 'chem' }>()

const tab = ref<'type' | 'draw'>('type')
const hidden = ref(false)

// The on-screen math keyboard (phones) would stay up over the canvas, the switch
// included, once the sheet is left.
const dropKeyboard = () => {
  ;(document.activeElement as HTMLElement | null)?.blur?.()
  ;(window as { mathVirtualKeyboard?: { hide: () => void } }).mathVirtualKeyboard?.hide()
}

const show = (t: 'type' | 'draw') => {
  if (t === 'draw') dropKeyboard()
  tab.value = t
}

const hide = () => {
  dropKeyboard()
  hidden.value = true
}
</script>

<style scoped>
.wpad {
  position: relative;
  flex-shrink: 0;
  height: 300px;
  margin-top: 12px;
}

.wpad__sheet {
  height: 100%;
  border-radius: 20px;
  border: 1px solid rgba(122, 162, 247, 0.18);
  background-color: rgba(122, 162, 247, 0.045);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.03), 0 6px 24px rgba(0, 0, 0, 0.18);
  overflow: hidden;
}

.wpad .wpad__draw {
  height: 100%;
  margin-top: 0;
}

.wpad__switch {
  position: absolute;
  right: 8px;
  bottom: 6px;
  display: flex;
  gap: 2px;
  z-index: 1;
  padding: 2px;
  border-radius: 999px;
  background: rgba(33, 33, 33, 0.85);
}

.wpad__switch button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  height: 30px;
  padding: 0 10px;
  border-radius: 999px;
  font-size: 0.8rem;
  color: rgba(122, 162, 247, 0.75);
  cursor: pointer;
  transition: background 0.2s ease, color 0.2s ease;
}

.wpad__switch button.on {
  color: #7aa2f7;
  background: rgba(122, 162, 247, 0.16);
}

.wpad__switch button:hover:not(.on) {
  background: rgba(122, 162, 247, 0.08);
}
/* Hidden: only the "Show pad" button, centred. !important wins over the room
   StudyFlashcard gives the pad (.stage--pad .study-pad, a side column on wide
   screens), which would otherwise stay reserved. */
.wpad--hidden {
  height: auto !important;
  flex: 0 0 auto !important;
  display: flex;
  justify-content: center;
}

.wpad__show {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 14px;
  border-radius: 999px;
  font-size: 0.85rem;
  color: #7aa2f7;
  background: rgba(122, 162, 247, 0.1);
  cursor: pointer;
}

.wpad__show:hover {
  background: rgba(122, 162, 247, 0.18);
}
</style>
