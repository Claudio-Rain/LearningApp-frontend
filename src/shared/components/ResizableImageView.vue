<template>
  <!-- An image in a card. While editing, clicking it shows a handle on its
       right edge to drag it wider or narrower, and a few quick sizes. -->
  <node-view-wrapper ref="wrapper" class="rimg" :class="{ 'rimg--active': editable && selected }">
    <div ref="frame" class="rimg__frame" :style="{ width: width ?? undefined }">
      <!-- A moving SVG gets play/pause and a timeline (AnimatedSvg); anything else is a plain picture. -->
      <animated-svg v-if="animated" :src="node.attrs.src" :alt="node.attrs.alt ?? ''" />
      <img v-else :src="node.attrs.src" :alt="node.attrs.alt ?? ''" :title="node.attrs.title ?? undefined" draggable="false" />
      <template v-if="editable">
        <span class="rimg__handle" title="Drag to resize" @pointerdown.prevent.stop="startResize" />
        <div v-if="selected" class="rimg__sizes" contenteditable="false">
          <button
            v-for="s in SIZES"
            :key="s.value"
            type="button"
            class="rimg__size"
            :class="{ 'rimg__size--on': width === s.value }"
            @mousedown.prevent
            @click="setWidth(s.value)"
          >
            {{ s.label }}
          </button>
          <button
            type="button"
            class="rimg__size"
            :class="{ 'rimg__size--on': !width }"
            title="Default size"
            @mousedown.prevent
            @click="setWidth(null)"
          >
            Auto
          </button>
        </div>
      </template>
    </div>
  </node-view-wrapper>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import { NodeViewWrapper, nodeViewProps } from '@tiptap/vue-3'
import AnimatedSvg from './AnimatedSvg.vue'
import { isAnimatedSvgSrc } from '@/utils/animatedSvg'

const props = defineProps(nodeViewProps)

const SIZES = [
  { label: '¼', value: '25%' },
  { label: '½', value: '50%' },
  { label: '¾', value: '75%' },
  { label: 'Full', value: '100%' },
]

const editable = computed(() => props.editor.isEditable)
const animated = computed(() => isAnimatedSvgSrc(props.node.attrs.src))
const width = computed<string | null>(() => props.node.attrs.width ?? null)

const setWidth = (value: string | null) => props.updateAttributes({ width: value })

// --- dragging the handle ----------------------------------------------------
// The frame follows the pointer live; the width is stored once, on release,
// as a percentage of the column.

const wrapper = ref<{ $el: HTMLElement } | null>(null)
const frame = ref<HTMLElement | null>(null)
let startX = 0
let startWidth = 0
let columnWidth = 0

const percentOf = (px: number) => `${Math.round(Math.min(100, Math.max(10, (px / columnWidth) * 100)))}%`

const onMove = (event: PointerEvent) => {
  if (!frame.value) return
  frame.value.style.width = percentOf(startWidth + (event.clientX - startX))
}

const stop = () => {
  window.removeEventListener('pointermove', onMove)
  window.removeEventListener('pointerup', onUp)
  window.removeEventListener('pointercancel', stop)
}

const onUp = () => {
  stop()
  if (frame.value) setWidth(frame.value.style.width)
}

const startResize = (event: PointerEvent) => {
  const column = wrapper.value?.$el
  if (!frame.value || !column) return
  startX = event.clientX
  startWidth = frame.value.getBoundingClientRect().width
  columnWidth = column.getBoundingClientRect().width
  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', onUp)
  window.addEventListener('pointercancel', stop)
}

onBeforeUnmount(stop)
</script>

<style scoped>
.rimg {
  display: flex;
  justify-content: center;
  margin: 1rem 0;
}

/* No size picked: a comfortable 560px (or the column, if narrower). The
   cards' pictures are mostly SVGs with no size of their own, which would
   otherwise fill the whole column. */
.rimg__frame {
  position: relative;
  width: 560px;
  max-width: 100%;
  line-height: 0;
}

.rimg__frame img {
  display: block;
  width: 100%;
  max-width: 100%;
  height: auto;
  border-radius: 10px;
}

.rimg--active .rimg__frame img {
  outline: 2px solid rgb(var(--v-theme-primary));
  outline-offset: 2px;
}

/* A pill on the right edge, shown on hover or when the image is picked. */
.rimg__handle {
  position: absolute;
  top: 50%;
  right: -7px;
  width: 8px;
  height: 44px;
  transform: translateY(-50%);
  border-radius: 999px;
  background: rgb(var(--v-theme-primary));
  box-shadow: 0 0 0 2px rgb(var(--v-theme-surface));
  cursor: ew-resize;
  opacity: 0;
  transition: opacity 0.15s ease;
  touch-action: none;
}

.rimg__frame:hover .rimg__handle,
.rimg--active .rimg__handle {
  opacity: 1;
}

.rimg__sizes {
  position: absolute;
  top: 10px;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  gap: 2px;
  padding: 3px;
  border-radius: 999px;
  background: rgba(20, 20, 20, 0.82);
  backdrop-filter: blur(6px);
  line-height: normal;
}

.rimg__size {
  min-width: 34px;
  padding: 3px 10px;
  border-radius: 999px;
  font-size: 0.78rem;
  font-weight: 600;
  color: rgba(255, 255, 255, 0.75);
  cursor: pointer;
}

.rimg__size:hover {
  color: #fff;
  background: rgba(255, 255, 255, 0.12);
}

.rimg__size--on {
  color: #0b1220;
  background: rgb(var(--v-theme-primary));
}
</style>
