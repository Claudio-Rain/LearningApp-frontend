<template>
  <!-- Only a marker: cards carrying a drawPad get a canvas in Study
       (StudyFlashcard.vue). Everywhere else, the collection list included, it
       shows nothing. -->
  <node-view-wrapper class="dpad-marker" contenteditable="false" />
</template>

<script setup lang="ts">
import { NodeViewWrapper, nodeViewProps } from '@tiptap/vue-3'

defineProps(nodeViewProps)
</script>

<style scoped>
.dpad-marker {
  display: none;
}
</style>
