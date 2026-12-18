<template>
  <!-- A pad under the Study card to write the answer by hand: a dot-grid sheet (reads as
       somewhere to draw), a hint that fades on the first stroke. Strokes live only in
       memory; keyed by card, so the next one starts blank. touch-action: none
       keeps the finger from scrolling the page while writing, and data-no-swipe keeps
       a sideways stroke from dragging the card toward the next one.
       Two fingers pinch to zoom and drag to move (a stroke the first finger began is
       dropped); Ctrl+wheel or a trackpad pinch zooms on a computer. Strokes keep the
       width they were drawn with, so zooming in writes finer. Once a pen has been
       used, one finger moves the sheet instead of drawing (a resting palm draws nothing). -->
  <div class="dpad" :style="gridStyle" data-no-swipe @click.stop @mousedown.prevent @selectstart.prevent @dblclick.prevent @contextmenu.prevent>
    <canvas
      ref="canvas"
      class="dpad__canvas"
      @pointerdown="down"
      @pointermove="move"
      @pointerup="up"
      @pointercancel="up"
      @wheel="wheel"
    />
    <span class="dpad__hint" :class="{ 'dpad__hint--gone': strokes.length }"><v-icon icon="mdi-draw" size="18" /> {{ hint }}</span>
    <div class="dpad__tools" :class="{ 'dpad__tools--on': strokes.length || zoomed }">
      <button v-if="zoomed" type="button" class="dpad__btn" title="Back to 100%" @click="resetView"><v-icon icon="mdi-fit-to-screen-outline" size="18" /></button>
      <button type="button" class="dpad__btn" title="Undo" :disabled="!strokes.length" @click="undo"><v-icon icon="mdi-undo" size="18" /></button>
      <button type="button" class="dpad__btn" title="Clear" :disabled="!strokes.length" @click="clear"><v-icon icon="mdi-eraser" size="18" /></button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'

withDefaults(defineProps<{ hint?: string }>(), { hint: 'draw the word here' })

type Pt = [number, number]
/** Points in sheet units; w is the line width, also in sheet units. */
type Stroke = { w: number; pts: Pt[] }

const MIN_ZOOM = 0.4
const MAX_ZOOM = 6
const LINE = 4

const canvas = ref<HTMLCanvasElement>()
const strokes = ref<Stroke[]>([])
/** Screen = sheet × s + (x, y), in CSS pixels from the pad's corner. */
const view = reactive({ s: 1, x: 0, y: 0 })
const zoomed = computed(() => view.s !== 1 || view.x !== 0 || view.y !== 0)

let current: Stroke | null = null
const pointers = new Map<number, Pt>()
let pinch: { d: number; mid: Pt; s: number; x: number; y: number } | null = null
let pan: { from: Pt; x: number; y: number } | null = null
let penSeen = false
let ro: ResizeObserver | undefined

// The dots move and grow with the sheet, so zooming reads as zooming.
const gridStyle = computed(() => ({
  backgroundSize: `${20 * view.s}px ${20 * view.s}px`,
  backgroundPosition: `${view.x}px ${view.y}px`,
}))

const ink = () => getComputedStyle(canvas.value!).color

const redraw = () => {
  const c = canvas.value
  if (!c) return
  const ctx = c.getContext('2d')!
  const dpr = window.devicePixelRatio || 1
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, c.width, c.height)
  ctx.setTransform(dpr * view.s, 0, 0, dpr * view.s, dpr * view.x, dpr * view.y)
  ctx.strokeStyle = ink()
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  for (const s of strokes.value) {
    ctx.lineWidth = s.w
    ctx.beginPath()
    s.pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
    if (s.pts.length === 1) ctx.lineTo(s.pts[0]![0] + 0.1, s.pts[0]![1])
    ctx.stroke()
  }
}

// Points are kept in sheet units, so a resize only rescales the backing store.
const fit = () => {
  const c = canvas.value
  if (!c) return
  const dpr = window.devicePixelRatio || 1
  const box = c.getBoundingClientRect()
  c.width = Math.round(box.width * dpr)
  c.height = Math.round(box.height * dpr)
  redraw()
}

const screenAt = (e: { clientX: number; clientY: number }): Pt => {
  const box = canvas.value!.getBoundingClientRect()
  return [e.clientX - box.left, e.clientY - box.top]
}

const toSheet = ([x, y]: Pt): Pt => [(x - view.x) / view.s, (y - view.y) / view.s]

const clampZoom = (s: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, s))

/** Zoom to s keeping the sheet point under screen point p where it is. */
const zoomAround = (p: Pt, s: number) => {
  const [wx, wy] = toSheet(p)
  view.s = clampZoom(s)
  view.x = p[0] - wx * view.s
  view.y = p[1] - wy * view.s
}

const twoFingers = (): [Pt, Pt] => {
  const [a, b] = [...pointers.values()]
  return [a!, b!]
}

const startPinch = () => {
  const [a, b] = twoFingers()
  pinch = {
    d: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1,
    mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2],
    s: view.s,
    x: view.x,
    y: view.y,
  }
}

// A hard click (read as a double click), a long press or a stroke that runs off
// the pad used to select the card's text above. While a pointer is down, nothing
// on the page can be selected, and whatever was selected is let go.
const lockSelection = (on: boolean) => {
  document.documentElement.classList.toggle('dpad-drawing', on)
  if (on) window.getSelection()?.removeAllRanges()
}

const down = (e: PointerEvent) => {
  e.preventDefault()
  lockSelection(true)
  canvas.value!.setPointerCapture(e.pointerId)
  const p = screenAt(e)
  pointers.set(e.pointerId, p)
  if (e.pointerType === 'pen') penSeen = true

  if (pointers.size === 2) {
    // The first finger was not writing but the start of a pinch.
    if (current) {
      strokes.value.pop()
      current = null
    }
    pan = null
    startPinch()
    redraw()
    return
  }
  if (pointers.size > 2) return

  if (e.pointerType === 'touch' && penSeen) {
    pan = { from: p, x: view.x, y: view.y }
    return
  }
  current = { w: LINE / view.s, pts: [toSheet(p)] }
  strokes.value.push(current)
  redraw()
}

const move = (e: PointerEvent) => {
  if (!pointers.has(e.pointerId)) return
  const p = screenAt(e)
  pointers.set(e.pointerId, p)

  if (pinch && pointers.size >= 2) {
    const [a, b] = twoFingers()
    const d = Math.hypot(a[0] - b[0], a[1] - b[1])
    const mid: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
    const s = clampZoom((pinch.s * d) / pinch.d)
    // The sheet point under the starting midpoint follows the fingers.
    const wx = (pinch.mid[0] - pinch.x) / pinch.s
    const wy = (pinch.mid[1] - pinch.y) / pinch.s
    view.s = s
    view.x = mid[0] - wx * s
    view.y = mid[1] - wy * s
    redraw()
  } else if (pan) {
    view.x = pan.x + p[0] - pan.from[0]
    view.y = pan.y + p[1] - pan.from[1]
    redraw()
  } else if (current) {
    current.pts.push(toSheet(p))
    redraw()
  }
}

// A finger left over from a pinch does nothing until it is lifted too.
const up = (e: PointerEvent) => {
  pointers.delete(e.pointerId)
  if (!pointers.size) lockSelection(false)
  if (pointers.size < 2) pinch = null
  current = null
  pan = null
}

const wheel = (e: WheelEvent) => {
  if (e.ctrlKey) {
    e.preventDefault()
    zoomAround(screenAt(e), view.s * Math.exp(-e.deltaY * 0.01))
    redraw()
  } else if (zoomed.value) {
    e.preventDefault()
    view.x -= e.deltaX
    view.y -= e.deltaY
    redraw()
  }
}

const resetView = () => {
  Object.assign(view, { s: 1, x: 0, y: 0 })
  redraw()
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

onBeforeUnmount(() => {
  ro?.disconnect()
  lockSelection(false)
})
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
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.03), 0 6px 24px rgba(0, 0, 0, 0.18);
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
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

<style>
/* Set by DrawPad while a stroke is being drawn (see lockSelection). */
html.dpad-drawing,
html.dpad-drawing * {
  user-select: none !important;
  -webkit-user-select: none !important;
}
</style>
