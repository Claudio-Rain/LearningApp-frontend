<template>
  <!-- A pad under the Study card to write the answer by hand: a dot-grid sheet (reads as
       somewhere to draw), a hint that fades on the first stroke. Strokes live only in
       memory; keyed by card, so the next one starts blank. touch-action: none
       keeps the finger from scrolling the page while writing, and data-no-swipe keeps
       a sideways stroke from dragging the card toward the next one. -->
  <div class="dpad" data-no-swipe @click.stop>
    <canvas
      ref="canvas"
      class="dpad__canvas"
      @pointerdown="down"
      @pointermove="move"
      @pointerup="up"
      @pointercancel="up"
      @pointerleave="up"
    />
    <span class="dpad__hint" :class="{ 'dpad__hint--gone': strokes.length }"><v-icon icon="mdi-draw" size="18" /> draw the word here</span>
    <div class="dpad__tools" :class="{ 'dpad__tools--on': strokes.length }">
      <button type="button" class="dpad__btn" title="Undo" :disabled="!strokes.length" @click="undo"><v-icon icon="mdi-undo" size="18" /></button>
      <button type="button" class="dpad__btn" title="Clear" :disabled="!strokes.length" @click="clear"><v-icon icon="mdi-eraser" size="18" /></button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'

type Pt = [number, number]
const canvas = ref<HTMLCanvasElement>()
const strokes = ref<Pt[][]>([])
let current: Pt[] | null = null
let ro: ResizeObserver | undefined

const ink = () => getComputedStyle(canvas.value!).color

const redraw = () => {
  const c = canvas.value
  if (!c) return
  const ctx = c.getContext('2d')!
  const dpr = window.devicePixelRatio || 1
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, c.width, c.height)
  ctx.strokeStyle = ink()
  ctx.lineWidth = 4
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  for (const s of strokes.value) {
    ctx.beginPath()
    s.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
    if (s.length === 1) ctx.lineTo(s[0]![0] + 0.1, s[0]![1])
    ctx.stroke()
  }
}

// Points are kept in CSS pixels, so a resize only rescales the backing store.
const fit = () => {
  const c = canvas.value
  if (!c) return
  const dpr = window.devicePixelRatio || 1
  const box = c.getBoundingClientRect()
  c.width = Math.round(box.width * dpr)
  c.height = Math.round(box.height * dpr)
  redraw()
}

const at = (e: PointerEvent): Pt => {
  const box = canvas.value!.getBoundingClientRect()
  return [e.clientX - box.left, e.clientY - box.top]
}

const down = (e: PointerEvent) => {
  e.preventDefault()
  canvas.value!.setPointerCapture(e.pointerId)
  current = [at(e)]
  strokes.value.push(current)
  redraw()
}

const move = (e: PointerEvent) => {
  if (!current) return
  current.push(at(e))
  redraw()
}

const up = () => {
  current = null
}

const undo = () => {
  strokes.value.pop()
  redraw()
}

const clear = () => {
  strokes.value = []
  redraw()
}

onMounted(() => {
  ro = new ResizeObserver(fit)
  ro.observe(canvas.value!)
})

onBeforeUnmount(() => ro?.disconnect())
</script>

<style scoped>
.dpad {
  position: relative;
  flex-shrink: 0;
  height: 210px;
  margin-top: 12px;
  border-radius: 20px;
  border: 1px solid rgba(122, 162, 247, 0.18);
  background-color: rgba(122, 162, 247, 0.045);
  background-image: radial-gradient(rgba(122, 162, 247, 0.22) 1px, transparent 1.3px);
  background-size: 20px 20px;
  background-position: center;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.03), 0 6px 24px rgba(0, 0, 0, 0.18);
  user-select: none;
  transition: border-color 0.2s ease;
}

.dpad:hover {
  border-color: rgba(122, 162, 247, 0.32);
}

.dpad__canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  border-radius: inherit;
  touch-action: none;
  cursor: crosshair;
  color: rgba(var(--v-theme-on-surface), 0.92);
}

.dpad__hint {
  position: absolute;
  left: 50%;
  top: 50%;
  transform: translate(-50%, -50%);
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: rgba(122, 162, 247, 0.7);
  font-size: 0.95rem;
  letter-spacing: 0.01em;
  white-space: nowrap;
  pointer-events: none;
  transition: opacity 0.25s ease;
}

.dpad__hint--gone {
  opacity: 0;
}

.dpad__tools {
  position: absolute;
  top: 6px;
  right: 6px;
  display: flex;
  gap: 2px;
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.2s ease;
}

.dpad__tools--on {
  opacity: 1;
  pointer-events: auto;
}

.dpad__btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border-radius: 50%;
  color: #7aa2f7;
  cursor: pointer;
  transition: opacity 0.2s ease;
}

.dpad__btn:disabled {
  opacity: 0.3;
  cursor: default;
}

.dpad__btn:hover:not(:disabled) {
  background: rgba(122, 162, 247, 0.14);
}
</style>
