<template>
  <!-- "?" anywhere (outside a text field) shows the keys of the current screen. -->
  <v-dialog v-model="open" max-width="460">
    <v-card :title="`Keyboard shortcuts · ${screen.title}`">
      <v-card-text>
        <table class="shortcuts">
          <tr v-for="s in screen.keys" :key="s.keys">
            <td><kbd v-for="k in s.keys.split(' ')" :key="k">{{ k }}</kbd></td>
            <td>{{ s.does }}</td>
          </tr>
        </table>
        <p v-if="screen.touch" class="shortcuts__touch">📱 {{ screen.touch }}</p>
        <template v-if="spoken.length">
          <h3 class="shortcuts__heading">Say it (microphone on)</h3>
          <table class="shortcuts">
            <tr v-for="c in spoken" :key="c.id">
              <td>{{ c.phrases }}</td>
              <td>{{ c.label }}</td>
            </tr>
          </table>
        </template>
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn text="Close" @click="open = false" />
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { isOverlayOpen, isTypingTarget } from '@/utils/keyboardNav'
import { activeCommands } from '@/shared/commands/registry'
import { voiceSupported } from '@/shared/commands/voice'

interface Screen { title: string; keys: { keys: string; does: string }[]; touch?: string }

const SCREENS: Record<string, Screen> = {
  collections: {
    title: 'Collections',
    keys: [
      { keys: '↓ ↑', does: 'Move through the list (also J / K)' },
      { keys: '→ ←', does: 'Open / close a folder of collections' },
      { keys: 'Enter', does: 'Open the collection' },
      { keys: 'S', does: 'Study the collection' },
    ],
  },
  collection: {
    title: 'Collection',
    keys: [
      { keys: '↓ ↑', does: 'Next / previous item (also J / K)' },
      { keys: 'Alt+↓ Alt+↑', does: 'Next / previous collection in the same category' },
      { keys: 'Esc', does: 'Back to the list (phone)' },
    ],
    touch: 'Swipe the open item for the next / previous one; swipe the list for the next / previous collection.',
  },
  study: {
    title: 'Study',
    keys: [
      { keys: 'Space Enter', does: 'Flip the card' },
      { keys: '→ ←', does: 'Next / previous card' },
      { keys: '1 2 3 4', does: 'Rate a flipped card: very hard … easy' },
      { keys: '0 9', does: 'Reset / mark as learned' },
      { keys: 'C', does: 'Chat about the card' },
      { keys: 'K', does: 'Code scratchpad' },
      { keys: 'P', does: 'Presentation mode' },
      { keys: 'V', does: 'Voice commands on / off' },
      { keys: 'Esc', does: 'Close the open panel' },
    ],
    touch: 'Swipe the card left / right for the next / previous one.',
  },
}

const route = useRoute()
const open = ref(false)

const screen = computed<Screen>(() => {
  const name = String(route.name)
  if (name === 'collectionView' || name === 'collectionItemView') return SCREENS.collection!
  return SCREENS[name] ?? { title: 'This screen', keys: [{ keys: '?', does: 'Show this help' }] }
})

// Voice phrases come from the screen's registered commands, so this list can't
// drift from what the microphone actually understands. Two per command is enough.
const spoken = computed(() => !voiceSupported ? [] : (activeCommands.value[0] ?? [])
  .map(c => ({ id: c.id, label: c.label, said: c.phrases?.length ? c.phrases : (c.examples ?? []) }))
  .filter(c => c.said.length)
  .map(c => ({ id: c.id, label: c.label, phrases: c.said.slice(0, 2).map(p => `“${p}”`).join(' / ') })))

const onKeydown = (e: KeyboardEvent) => {
  if (e.key !== '?' || isTypingTarget(e.target) || (isOverlayOpen() && !open.value)) return
  e.preventDefault()
  open.value = !open.value
}

onMounted(() => window.addEventListener('keydown', onKeydown))
onUnmounted(() => window.removeEventListener('keydown', onKeydown))
</script>

<style scoped>
.shortcuts {
  width: 100%;
  border-collapse: collapse;
}
.shortcuts td {
  padding: 6px 4px;
  vertical-align: top;
}
.shortcuts td:first-child {
  white-space: nowrap;
  width: 1%;
  padding-right: 16px;
}
kbd {
  display: inline-block;
  margin: 0 4px 2px 0;
  padding: 1px 7px;
  border-radius: 5px;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.25);
  border-bottom-width: 2px;
  font-family: inherit;
  font-size: 0.85rem;
}
.shortcuts__heading {
  margin: 16px 0 4px;
  font-size: 0.95rem;
  font-weight: 600;
}
.shortcuts__touch {
  margin-top: 12px;
  opacity: 0.8;
}
</style>
