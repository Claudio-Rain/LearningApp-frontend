<!-- FunctionPlotNode.vue -->
<!--
  Node view for `functionPlot` (shared/tiptap/plot.ts). Draws the plot with
  function-plot (see shared/tiptap/plotDraw.ts) and lets you explore it: the
  plot sits behind a shield until clicked, so scrolling a card or swiping on a
  phone never gets trapped by the chart's own pan/zoom. Even then a plain mouse
  wheel keeps scrolling the page; zooming takes Ctrl/⌘ + wheel or a trackpad
  pinch. Named curves get a legend; the title and legend render $...$ math.
  In an editable editor, "Edit" opens a small form whose changes preview live
  and are saved with Done.
-->
<template>
  <node-view-wrapper
    class="fplot"
    :class="{ 'fplot--selected': selected, 'fplot--active': active }"
  >
    <!-- eslint-disable-next-line vue/no-v-html -- richTextHtml escapes text and KaTeX escapes math -->
    <div v-if="shown.title" class="fplot__title" contenteditable="false" v-html="richTextHtml(live(shown.title))" />

    <!-- Clicks stay here: a flashcard flips on any click, and exploring the
         plot on the back of a card shouldn't turn it over. -->
    <div
      ref="frame"
      class="fplot__frame"
      :class="{ 'fplot__frame--on-tip': hovered !== null }"
      :data-hl="highlight ?? undefined"
      contenteditable="false"
      @click.stop
      @wheel.capture="onWheel"
      @pointerdown.capture="onFramePointerDown"
      @pointermove="onFramePointerMove"
      @pointerup="onFramePointerUp"
      @pointercancel="onFramePointerUp"
      @touchstart.capture="onFrameTouchStart"
    >
      <div v-show="!space" ref="target" class="fplot__target" />

      <!-- A 3D plot (shared/tiptap/plot3d.ts): flat SVG shapes, turned by dragging. -->
      <svg
        v-if="space && shapes3d.length"
        class="fplot__space"
        :class="{ 'fplot__space--grab': active }"
        :width="size3d.w"
        :height="size3d.h"
        :viewBox="`0 0 ${size3d.w} ${size3d.h}`"
        @pointerdown="startRotate"
        @pointermove="rotate"
        @pointerup="stopRotate"
        @pointercancel="stopRotate"
      >
        <template v-for="(s, i) in shapes3d" :key="i">
          <line
            v-if="s.kind === 'line'"
            :data-c="colorIndex(s.color)"
            :x1="s.x1"
            :y1="s.y1"
            :x2="s.x2"
            :y2="s.y2"
            :stroke="s.color"
            :stroke-width="s.width"
            :stroke-opacity="s.opacity"
            :stroke-dasharray="s.dash"
            stroke-linecap="round"
          />
          <polygon
            v-else-if="s.kind === 'polygon'"
            :data-c="colorIndex(s.color)"
            :points="s.points"
            :fill="s.color"
            :fill-opacity="s.opacity"
            :stroke="s.color"
            :stroke-opacity="s.stroke"
            stroke-width="1.5"
            stroke-linejoin="round"
          />
          <circle
            v-else-if="s.kind === 'circle'"
            :data-c="colorIndex(s.color)"
            :cx="s.cx"
            :cy="s.cy"
            :r="s.r"
            :fill="s.fill ? s.color : 'none'"
            :stroke="s.color"
            stroke-width="2"
            :opacity="s.opacity"
          />
          <text
            v-else
            class="fplot__text3d"
            :data-c="colorIndex(s.color)"
            :x="s.x"
            :y="s.y"
            :fill="s.color"
            :fill-opacity="s.opacity"
            :text-anchor="s.anchor"
            :font-size="s.size"
            :font-weight="s.weight"
          >{{ s.text }}</text>
        </template>
      </svg>

      <!-- Tips that can be dragged, and the coordinates of the one under the pointer. -->
      <template v-if="active && !shownError">
        <span
          v-for="h in handles"
          :key="h.index"
          class="fplot__handle"
          :class="{ 'fplot__handle--on': h.index === hovered }"
          :style="{ left: `${h.x}px`, top: `${h.y}px`, borderColor: h.color }"
        />
        <span
          v-if="hoveredHandle"
          class="fplot__coords"
          :style="{ left: `${hoveredHandle.x}px`, top: `${hoveredHandle.y}px`, color: hoveredHandle.color }"
        >{{ hoveredHandle.text }}</span>
      </template>

      <div v-if="shownError" class="fplot__message fplot__message--error">Couldn't plot {{ shownError }}</div>
      <div v-else-if="!hasPlotContent(shown)" class="fplot__message">Empty plot</div>

      <button
        v-if="!active && !shownError && hasPlotContent(shown)"
        type="button"
        class="fplot__shield"
        @click="activate"
      >
        <span class="fplot__hint">{{
          space ? 'Click to explore · drag to rotate in 3D' : 'Click to explore · drag to move · Ctrl + scroll to zoom'
        }}{{ targets.length ? ' · drag the ringed tips' : '' }}</span>
      </button>

      <div class="fplot__tools">
        <!-- 3D: jump to a view along an axis. From above, a vector along z
             is the ⊙ of "out of the screen". -->
        <template v-if="space && shapes3d.length">
          <button
            v-for="v in PRESET_VIEWS"
            :key="v.name"
            type="button"
            class="fplot__tool fplot__tool--text"
            :title="v.title"
            @click.stop="presetView(v)"
          >
            {{ v.name }}
          </button>
        </template>
        <!-- Shown whenever the view was moved, even after leaving explore mode,
             so a stray zoom can always be undone. -->
        <button v-if="viewMoved" type="button" class="fplot__tool fplot__tool--text" title="Back to the original view" @click="draw">
          <v-icon size="16">mdi-restore</v-icon>
          <span>Reset view</span>
        </button>
        <button
          v-if="hasPlotContent(shown) && !shownError"
          type="button"
          class="fplot__tool"
          :title="isFull ? 'Exit full screen' : 'Full screen'"
          @click.stop="toggleFull"
        >
          <v-icon size="16">{{ isFull ? 'mdi-fullscreen-exit' : 'mdi-fullscreen' }}</v-icon>
        </button>
        <button v-if="editable && !editing" type="button" class="fplot__tool" title="Edit plot" @click="startEdit">
          <v-icon size="16">mdi-pencil</v-icon>
        </button>
      </div>
    </div>

    <div v-if="legend.length" class="fplot__legend" contenteditable="false">
      <span v-for="item in legend" :key="item.index" class="fplot__legend-item">
        <i class="fplot__swatch" :class="{ 'fplot__swatch--dot': item.dot }" :style="{ background: item.color }" />
        <!-- eslint-disable-next-line vue/no-v-html -- see the title above -->
        <span v-html="richTextHtml(live(item.label))" />
      </span>
    </div>

    <!-- Drag a slider and the curves redraw with that value. Clicks stay here
         too (a flashcard flips on any click). Not saved: every viewer starts
         from the values the plot was written with. -->
    <div v-if="params.length" class="fplot__sliders" contenteditable="false" @click.stop>
      <label v-for="p in params" :key="p.name" class="fplot__slider">
        <span class="fplot__slider-name">
          <!-- A slider labelled with a symbol reads as that symbol ("θ = 60°"):
               its name (t) is only for the formulas. A descriptive label
               ("amplitude") keeps the name, which the formulas use. -->
          <!-- eslint-disable-next-line vue/no-v-html -- see the title above -->
          <span v-if="p.label" class="fplot__slider-label" v-html="richTextHtml(sliderLabel(p).name)" />
          <code>{{ sliderLabel(p).symbol ? '' : `${p.name} ` }}= {{ formatValue(valueOf(p), p) }}{{ sliderLabel(p).unit }}</code>
          <button
            type="button"
            class="fplot__play"
            :title="playing === p.name ? 'Pause' : 'Play: move it on its own'"
            @click.prevent="togglePlay(p)"
          >
            <v-icon size="16">{{ playing === p.name ? 'mdi-pause' : 'mdi-play' }}</v-icon>
          </button>
        </span>
        <input
          type="range"
          :min="p.min"
          :max="p.max"
          :step="stepOf(p)"
          :value="valueOf(p)"
          @input="setValue(p, $event)"
        />
        <!-- Values worth stopping at: ticks under the track, click one to jump there. -->
        <span v-if="p.marks?.length" class="fplot__marks">
          <button
            v-for="m in p.marks"
            :key="m"
            type="button"
            class="fplot__mark"
            :class="{ 'fplot__mark--on': Math.abs(valueOf(p) - m) < 1e-9 }"
            :style="{ left: markLeft(p, m) }"
            @click.prevent="stopPlay(), (values[p.name] = m)"
          >
            {{ formatMark(m) }}{{ sliderLabel(p).unit.trim() === '°' ? '°' : '' }}
          </button>
        </span>
      </label>
      <button
        v-if="slidersMoved"
        type="button"
        class="fplot__tool fplot__tool--text fplot__slider-reset"
        title="Back to the starting values"
        @click="resetValues"
      >
        <v-icon size="16">mdi-restore</v-icon>
        <span>Reset</span>
      </button>
    </div>

    <div v-if="editing" class="fplot__form" contenteditable="false" @keydown.esc.prevent="cancel">
      <label class="fplot__field fplot__field--wide">
        <span>Title (optional, $…$ for math)</span>
        <input v-model="draft.title" placeholder="ε-δ definition for $f(x) = x^2$" spellcheck="false" />
      </label>
      <label class="fplot__field fplot__field--wide">
        <span>Functions of x, one per line — a "name" in quotes labels the curve</span>
        <textarea
          ref="firstField"
          v-model="draft.functions"
          rows="2"
          spellcheck="false"
          placeholder="x^2 &quot;f(x)&quot;&#10;1.5 &quot;L + ε&quot;"
        />
      </label>
      <label class="fplot__field fplot__field--wide">
        <span>Vectors, points, guide lines and sliders (optional), one per line</span>
        <textarea
          v-model="draft.marks"
          rows="3"
          spellcheck="false"
          placeholder="vector: 3, 1 &quot;a&quot;&#10;point: 1, 1 &quot;(a, L)&quot;&#10;hline: 1.5 &quot;L + ε&quot;&#10;slider: a = 1, -3..3 &quot;amplitude&quot;"
        />
      </label>
      <div class="fplot__row">
        <label class="fplot__field">
          <span>x from</span><input v-model="draft.xFrom" placeholder="-5" spellcheck="false" />
        </label>
        <label class="fplot__field">
          <span>x to</span><input v-model="draft.xTo" placeholder="5" spellcheck="false" />
        </label>
        <label class="fplot__field">
          <span>y from</span><input v-model="draft.yFrom" placeholder="auto" spellcheck="false" />
        </label>
        <label class="fplot__field">
          <span>y to</span><input v-model="draft.yTo" placeholder="auto" spellcheck="false" />
        </label>
      </div>
      <div class="fplot__row">
        <label class="fplot__check">
          <input v-model="draft.tangent" type="checkbox" />
          <span>Tangent line (follows the pointer)</span>
        </label>
        <label class="fplot__field">
          <span>Area from</span><input v-model="draft.areaFrom" placeholder="—" spellcheck="false" />
        </label>
        <label class="fplot__field">
          <span>Area to</span><input v-model="draft.areaTo" placeholder="—" spellcheck="false" />
        </label>
      </div>
      <p class="fplot__help">
        Write <code>x^2</code>, <code>3x</code>, <code>sqrt(x)</code>, <code>sin(x)</code>, <code>ln(x)</code>,
        <code>e^x</code>, <code>pi</code> — always with parentheses: <code>sin(x)</code>, not <code>sin x</code>.
        Numbers accept <code>-2pi</code> or <code>pi/2</code>. Tangent and area apply to the first function.
        <code>vline</code> is vertical (x = …), <code>hline</code> horizontal (y = …).
        Write a sequence in <code>n</code> (e.g. <code>(-1)^n/n</code>) to draw it as dots at whole n.
        <code>slider: a = 1, -3..3</code> adds a slider for <code>a</code>, to use in the functions
        (<code>a*sin(x)</code>). <code>vector: 3, 1 "a"</code> draws an arrow from the origin;
        <code>vector: 1, 2 from 3, 1</code> starts it at (3, 1). A plot of only vectors needs no function.
        A third component (<code>vector: 3, 1, 2</code>, <code>point: 1, 0, 2 "A"</code>) makes it a 3D plot you can
        rotate; there <code>polygon: 0,0,0; 3,1,0; 4,3,0; 1,2,0</code> shades a face and
        <code>view: 35, 20</code> sets the camera (azimuth, elevation in degrees). <code>arc: 0, t "θ"</code> marks the angle from 0 to t (radians) at the origin, or
        elsewhere with <code>at 2, 0</code>. <code>segment: …</code> is written like a vector and drawn dashed with
        no head. <code>slider: t = 60, 0..180 marks 0, 90, 180</code> adds ticks it snaps to.
        <code>{=±expr}</code> colours a live value by its sign. <code>{=6*cos(t)}</code> in the
        title or a label shows that value live as the sliders move.
      </p>
      <div class="fplot__actions">
        <button type="button" class="fplot__btn fplot__btn--danger" @click="deleteNode()">Delete</button>
        <span class="fplot__spacer" />
        <button type="button" class="fplot__btn" @click="cancel">Cancel</button>
        <button type="button" class="fplot__btn fplot__btn--primary" @click="commit">Done</button>
      </div>
    </div>
  </node-view-wrapper>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { NodeViewWrapper, nodeViewProps } from '@tiptap/vue-3'
import functionPlot, { type Chart } from 'function-plot'
import 'katex/dist/katex.min.css'
import {
  formatNumber,
  isSequence,
  is3D,
  markLines,
  parseNumber,
  parsePlotSpec,
  sliderLines,
  spaceLines,
  vectorLines,
  hasPlotContent,
  plainLabel,
  type PlotParam,
  type PlotSpec,
} from '@/utils/plotSpec'
import { COLORS, buildPlot, fillValues, richTextHtml, scopeFor } from '../tiptap/plotDraw'
import { DEFAULT_VIEW, buildScene3D, fitFrame, projector, type Frame, type Shape, type View } from '../tiptap/plot3d'
import { dragTargets, tipOf, tipText, valueForPointer, type DragTarget, type Vec3 } from '../tiptap/plotDrag'

const props = defineProps(nodeViewProps)

const frame = ref<HTMLElement | null>(null)
const target = ref<HTMLElement | null>(null)
const firstField = ref<HTMLTextAreaElement | null>(null)
const error = ref('')
const active = ref(false)
const editing = ref(false)
const width = ref(0)
/** True once the user has panned or zoomed away from the saved view. */
const viewMoved = ref(false)

const editable = computed(() => props.editor.isEditable)

const saved = computed<PlotSpec>(() => {
  const a = props.node.attrs
  return {
    functions: a.functions ?? [],
    labels: a.labels ?? undefined,
    title: a.title ?? undefined,
    points: a.points ?? undefined,
    lines: a.lines ?? undefined,
    xDomain: a.xDomain ?? null,
    yDomain: a.yDomain ?? null,
    tangent: !!a.tangent,
    area: a.area ?? null,
    params: a.params ?? undefined,
    vectors: a.vectors ?? undefined,
    arcs: a.arcs ?? undefined,
    polygons: a.polygons ?? undefined,
    view: a.view ?? null,
  }
})

// --- editing ---------------------------------------------------------------

const draft = reactive({
  title: '',
  functions: '',
  marks: '',
  xFrom: '',
  xTo: '',
  yFrom: '',
  yTo: '',
  tangent: false,
  areaFrom: '',
  areaTo: '',
})

const fmt = (n: number | undefined) => (n === undefined ? '' : formatNumber(n))

const rangeFrom = (from: string, to: string): [number, number] | null => {
  const lo = parseNumber(from)
  const hi = parseNumber(to)
  if (lo === null || hi === null || lo === hi) return null
  return lo < hi ? [lo, hi] : [hi, lo]
}

// The two textareas use the ```plot text syntax, so one parser serves both
// Claude's blocks and the form.
const draftSpec = computed<PlotSpec>(() => {
  const parsed = parsePlotSpec(`${draft.functions}\n${draft.marks}`)
  return {
    functions: parsed?.functions ?? [],
    labels: parsed?.labels,
    title: draft.title.trim() || undefined,
    points: parsed?.points,
    lines: parsed?.lines,
    xDomain: rangeFrom(draft.xFrom, draft.xTo),
    yDomain: rangeFrom(draft.yFrom, draft.yTo),
    tangent: draft.tangent,
    area: rangeFrom(draft.areaFrom, draft.areaTo),
    params: parsed?.params,
    vectors: parsed?.vectors,
    arcs: parsed?.arcs,
    polygons: parsed?.polygons,
    view: parsed?.view ?? null,
  }
})

/** What's on screen: the live draft while editing, the saved attrs otherwise. */
const shown = computed(() => (editing.value ? draftSpec.value : saved.value))

const legend = computed(() =>
  shown.value.functions
    .map((fn, i) => ({
      index: i,
      label: shown.value.labels?.[i] ?? '',
      color: COLORS[i % COLORS.length],
      dot: isSequence(fn),
    }))
    .filter(item => item.label)
)

function startEdit() {
  const s = saved.value
  Object.assign(draft, {
    title: s.title ?? '',
    // A new plot starts as y = x^2; a vectors-only plot keeps its empty field.
    functions: s.functions.length
      ? s.functions.map((fn, i) => (s.labels?.[i] ? `${fn} "${s.labels[i]}"` : fn)).join('\n')
      : hasPlotContent(s) ? '' : 'x^2',
    marks: [...vectorLines(s), ...spaceLines(s), ...markLines(s), ...sliderLines(s)].join('\n'),
    xFrom: fmt(s.xDomain?.[0]),
    xTo: fmt(s.xDomain?.[1]),
    yFrom: fmt(s.yDomain?.[0]),
    yTo: fmt(s.yDomain?.[1]),
    tangent: !!s.tangent,
    areaFrom: fmt(s.area?.[0]),
    areaTo: fmt(s.area?.[1]),
  })
  editing.value = true
  nextTick(() => firstField.value?.focus())
}

function commit() {
  const s = draftSpec.value
  if (!hasPlotContent(s)) {
    props.deleteNode()
    return
  }
  editing.value = false
  // Every attr explicitly: updateAttributes merges, so a field left out would
  // keep its old value instead of being cleared.
  props.updateAttributes({
    functions: s.functions,
    labels: s.labels ?? null,
    title: s.title ?? null,
    points: s.points ?? null,
    lines: s.lines ?? null,
    xDomain: s.xDomain ?? null,
    yDomain: s.yDomain ?? null,
    tangent: !!s.tangent,
    area: s.area ?? null,
    params: s.params ?? null,
    vectors: s.vectors ?? null,
    arcs: s.arcs ?? null,
    polygons: s.polygons ?? null,
    view: s.view ?? null,
  })
}

function cancel() {
  editing.value = false
  // A plot that was never filled in has nothing to go back to.
  if (!hasPlotContent(saved.value)) props.deleteNode()
}

// --- sliders -----------------------------------------------------------------

const params = computed<PlotParam[]>(() => shown.value.params ?? [])

// Where each slider sits now; a name missing here is at its starting value.
const values = reactive<Record<string, number>>({})

const valueOf = (p: PlotParam) => values[p.name] ?? p.value

// About 200 positions across the range, on a round number.
const stepOf = (p: PlotParam) => {
  const raw = (p.max - p.min) / 200
  const magnitude = 10 ** Math.floor(Math.log10(raw))
  return [1, 2, 5, 10].map(k => k * magnitude).find(s => s >= raw) ?? raw
}

const formatValue = (v: number, p: PlotParam) => {
  const decimals = Math.max(0, -Math.floor(Math.log10(stepOf(p))))
  return v.toFixed(Math.min(decimals, 4))
}

// Within this share of the range, a drag snaps onto a mark: landing on
// exactly 90° by hand is otherwise a matter of luck.
const SNAP = 0.025

function setValue(p: PlotParam, event: Event) {
  stopPlay()
  const v = Number((event.target as HTMLInputElement).value)
  const near = (p.marks ?? []).find(m => Math.abs(m - v) <= (p.max - p.min) * SNAP)
  values[p.name] = near ?? v
}

// The native thumb is about 16px wide and its centre travels 8px in from
// each end, so a mark sits at the same inset.
const markLeft = (p: PlotParam, m: number) => `calc(8px + (100% - 16px) * ${(m - p.min) / (p.max - p.min)})`

const formatMark = (m: number) => String(Math.round(m * 100) / 100)

/**
 * A slider label split into a name and a unit: a trailing "(unit)" is the
 * unit, so "θ (°)" reads "θ = 60°" and "v (m/s)" reads "v = 3 m/s".
 */
const sliderLabel = (p: PlotParam) => {
  const m = /^(.*?)\s*\(([^()]+)\)\s*$/.exec(p.label ?? '')
  const name = m ? m[1]!.trim() : (p.label ?? '')
  const unit = m ? m[2]!.trim() : ''
  return {
    name,
    unit: !unit ? '' : unit === '°' ? '°' : ` ${unit}`,
    /** A short symbol like θ or |a| stands in for the name. */
    symbol: name.replace(/\$/g, '').length > 0 && name.replace(/\$/g, '').length <= 3,
  }
}

/** A title or label with its {=expression} parts at the sliders' current values. */
const live = (text: string) => fillValues(text, scopeFor(shown.value, { ...values }), true)

const slidersMoved = computed(() => params.value.some(p => valueOf(p) !== p.value))

function resetValues() {
  for (const key of Object.keys(values)) delete values[key]
}

// A changed set of sliders (an edit, or another card) starts from its own values.
watch(() => JSON.stringify(params.value), resetValues)

// --- drawing ---------------------------------------------------------------

let chart: Chart | null = null

// function-plot's left margin is a fixed 40px, too narrow for 13px numbers
// like "-0.25"; this much extra room (matching .fplot__target's padding)
// keeps them from being clipped.
const AXIS_GUTTER = 14

const clear = () => {
  chart?.removeAllListeners()
  chart = null
  if (target.value) target.value.innerHTML = ''
}

// How far the view can go from where the plot was drawn: 3× out, 50× in, and
// panned at most one plot-width/height past any edge. Without limits one
// flick of the wheel threw the curve off into the thousands, nowhere in sight.
const MIN_ZOOM = 1 / 3
const MAX_ZOOM = 50

// d3-zoom's own wheel step, minus its ×10 boost for Ctrl — and Ctrl is what
// we ask for to zoom, so every notch was a huge jump. A trackpad pinch (also
// sent as Ctrl + wheel) gives small deltas, so those get a gentler boost.
const wheelDelta = (event: WheelEvent) => {
  const unit = event.deltaMode === 1 ? 0.05 : event.deltaMode ? 1 : 0.002
  const pinch = Math.abs(event.deltaY) < 40 ? 4 : 1
  return -event.deltaY * unit * pinch
}

interface ZoomBehavior {
  scaleExtent(extent: [number, number]): ZoomBehavior
  translateExtent(extent: [[number, number], [number, number]]): ZoomBehavior
  wheelDelta(delta: (event: WheelEvent) => number): ZoomBehavior
}

function tameZoom(c: Chart, w: number, h: number) {
  const zoom = (c as unknown as { meta?: { zoomBehavior?: ZoomBehavior } }).meta?.zoomBehavior
  zoom
    ?.scaleExtent([MIN_ZOOM, MAX_ZOOM])
    .translateExtent([
      [-w, -h],
      [2 * w, 2 * h],
    ])
    .wheelDelta(wheelDelta)
}

// --- 3D --------------------------------------------------------------------

const space = computed(() => is3D(shown.value))
const view3d = reactive<View>({ ...DEFAULT_VIEW })
const size3d = reactive({ w: 0, h: 0 })
const frame3d = ref<Frame | null>(null)

const scene3d = computed(() =>
  space.value && frame3d.value && size3d.w
    ? buildScene3D(shown.value, size3d.w, size3d.h, view3d, frame3d.value, { ...values })
    : null
)
const shapes3d = computed<Shape[]>(() => (scene3d.value && 'shapes' in scene3d.value ? scene3d.value.shapes : []))

const shownError = computed(() =>
  space.value ? (scene3d.value && 'error' in scene3d.value ? scene3d.value.error : '') : error.value
)

// Dragging turns the camera: sideways around the z-axis, up and down in elevation.
let dragFrom: { x: number; y: number } | null = null

function startRotate(event: PointerEvent) {
  if (!active.value) return
  dragFrom = { x: event.clientX, y: event.clientY }
  ;(event.currentTarget as Element).setPointerCapture(event.pointerId)
}

function rotate(event: PointerEvent) {
  if (!dragFrom) return
  view3d.azimuth -= (event.clientX - dragFrom.x) * 0.5
  view3d.elevation = Math.max(-89, Math.min(89, view3d.elevation + (event.clientY - dragFrom.y) * 0.5))
  dragFrom = { x: event.clientX, y: event.clientY }
  viewMoved.value = true
}

function stopRotate() {
  dragFrom = null
}

// Views along the axes. Top: x right, y up. Front: x right, z up. Side: y right, z up.
const PRESET_VIEWS = [
  { name: 'Top', title: 'Look down the z-axis', azimuth: -90, elevation: 90 },
  { name: 'Front', title: 'Look along the y-axis', azimuth: -90, elevation: 0 },
  { name: 'Side', title: 'Look along the x-axis', azimuth: 0, elevation: 0 },
] as const

function presetView(v: (typeof PRESET_VIEWS)[number]) {
  const view = { azimuth: v.azimuth, elevation: v.elevation }
  Object.assign(view3d, view)
  // Refit: a box that fitted the slanted view may not fit this one.
  frame3d.value = fitFrame(shown.value, size3d.w, size3d.h, view)
  viewMoved.value = true
}

function draw() {
  clear()
  error.value = ''
  viewMoved.value = false
  const el = target.value
  const spec = shown.value
  if (!el || !width.value || !hasPlotContent(spec)) return

  // The frame is capped in CSS, so this keeps a readable ~8:5 shape.
  const plotWidth = width.value - AXIS_GUTTER
  // Full screen: as tall as the screen allows, leaving room for the title and sliders.
  const height = isFull.value
    ? Math.max(320, window.innerHeight - 200)
    : Math.round(Math.min(460, Math.max(220, width.value * 0.62)))

  if (is3D(spec)) {
    const start: View = spec.view ? { azimuth: spec.view[0], elevation: spec.view[1] } : DEFAULT_VIEW
    Object.assign(view3d, start)
    Object.assign(size3d, { w: width.value, h: height })
    frame3d.value = fitFrame(spec, width.value, height, start)
    return
  }
  frame3d.value = null

  const built = buildPlot(spec, plotWidth, height, { ...values })
  if ('error' in built) {
    error.value = built.error
    return
  }
  try {
    chart = functionPlot({ ...built.options, target: el, width: plotWidth, height })
    tameZoom(chart, plotWidth, height)
    chart.on('zoom', () => {
      viewMoved.value = true
      updateHandles()
    })
    nextTick(updateHandles)
  } catch (e) {
    clear()
    error.value = e instanceof Error ? e.message : String(e)
  }
}

// Redraw at most once per frame, whatever triggered it.
let pending = 0
const scheduleDraw = () => {
  cancelAnimationFrame(pending)
  pending = requestAnimationFrame(draw)
}

watch(shown, scheduleDraw, { deep: true })
// A 3D scene follows the sliders by itself (scene3d), without resetting the camera.
watch(values, () => {
  if (!space.value) scheduleDraw()
})
watch(scene3d, () => nextTick(updateHandles))

let observer: ResizeObserver | null = null

// --- dragging tips -----------------------------------------------------------
//
// A tip that follows a slider can be grabbed: dragging it sets the slider
// (plotDrag.ts). Handles show where; hovering one shows its coordinates.

const targets = computed(() => dragTargets(shown.value))

interface Handle {
  index: number
  x: number
  y: number
  color: string
  text: string
}

const handles = ref<Handle[]>([])
/** The vector whose tip the pointer is on (or dragging), for its coordinates. */
const hovered = ref<number | null>(null)
const hoveredHandle = computed(() => handles.value.find(h => h.index === hovered.value) ?? null)

/** 3D positions to pixels inside the frame, for what is drawn right now. */
function screenMap(): ((p: Vec3) => { x: number; y: number }) | null {
  const f = frame.value
  if (!f) return null
  const fr = f.getBoundingClientRect()
  if (space.value) {
    const svg = f.querySelector('svg.fplot__space')
    if (!svg || !frame3d.value) return null
    const r = svg.getBoundingClientRect()
    const project = projector(size3d.w, size3d.h, { ...view3d }, frame3d.value)
    return p => {
      const q = project(p)
      return { x: r.left - fr.left + q.x, y: r.top - fr.top + q.y }
    }
  }
  const meta = chart?.meta
  const svg = target.value?.querySelector('svg')
  if (!meta?.xScale || !meta.yScale || !svg) return null
  const r = svg.getBoundingClientRect()
  const [left, top] = [meta.margin?.left ?? 0, meta.margin?.top ?? 0]
  const [xs, ys] = [meta.xScale, meta.yScale]
  return p => ({ x: r.left - fr.left + left + xs(p[0]), y: r.top - fr.top + top + ys(p[1]) })
}

function updateHandles() {
  const map = screenMap()
  const spec = shown.value
  if (!map || !targets.value.length) {
    handles.value = []
    return
  }
  const scope = scopeFor(spec, { ...values })
  // 2D arrows take their colours after the curves'; 3D ones from the first.
  const offset = space.value ? 0 : spec.functions.length
  handles.value = targets.value.flatMap(({ index }) => {
    const v = spec.vectors![index]!
    const tip = tipOf(v, scope)
    if (!tip) return []
    const { x, y } = map(tip)
    const name = plainLabel(fillValues(v.label ?? '', scope))
    return [{ index, x, y, color: COLORS[(offset + index) % COLORS.length]!, text: tipText(v, tip, name) }]
  })
}

const HIT_PX = 18
let dragging: DragTarget | null = null

const pointerIn = (event: PointerEvent) => {
  const r = frame.value!.getBoundingClientRect()
  return { x: event.clientX - r.left, y: event.clientY - r.top }
}

const handleNear = (event: PointerEvent) => {
  const p = pointerIn(event)
  let best: Handle | null = null
  let bestD = HIT_PX
  for (const h of handles.value) {
    const d = Math.hypot(h.x - p.x, h.y - p.y)
    if (d <= bestD) [best, bestD] = [h, d]
  }
  return best
}

// Capture phase: a press on a handle never reaches the chart's pan or the
// 3D rotation underneath.
function onFramePointerDown(event: PointerEvent) {
  if (!active.value) return
  const h = handleNear(event)
  if (!h) return
  dragging = targets.value.find(t => t.index === h.index) ?? null
  if (!dragging) return
  stopPlay()
  hovered.value = h.index
  event.stopPropagation()
  event.preventDefault() // no compatibility mousedown for d3-zoom either
  frame.value!.setPointerCapture(event.pointerId)
}

function onFramePointerMove(event: PointerEvent) {
  if (dragging) {
    const map = screenMap()
    if (!map) return
    const v = valueForPointer(shown.value, dragging, { ...values }, pointerIn(event), map, SNAP)
    if (v !== null) values[dragging.param.name] = v
    return
  }
  hovered.value = active.value ? (handleNear(event)?.index ?? null) : null
}

function onFramePointerUp() {
  dragging = null
}

// Touch: d3-zoom listens to touchstart, which a cancelled pointerdown doesn't stop.
function onFrameTouchStart(event: TouchEvent) {
  if (dragging) event.stopPropagation()
}

// --- highlighting from the text ------------------------------------------------
//
// Text tinted like an arrow (the {blue:a} of the explanation) highlights that
// arrow while the pointer is over it: arrows carry data-c, their colour index.

const TONE_INDEX: Record<string, number> = { blue: 0, red: 1, green: 2, orange: 3, purple: 4 }
const highlight = ref<number | null>(null)

const onToneOver = (event: MouseEvent) => {
  const tone = (event.target as Element | null)?.closest?.('[data-tone]')
  if (!tone || !props.editor.view.dom.contains(tone)) {
    highlight.value = null
    return
  }
  highlight.value = TONE_INDEX[tone.getAttribute('data-tone') ?? ''] ?? null
}

/** A 3D shape's colour index, when it is an arrow's colour. */
const colorIndex = (color: string) => {
  const i = COLORS.indexOf(color)
  return i < 0 ? undefined : String(i)
}

// --- play ----------------------------------------------------------------------
//
// ▶ sweeps a slider back and forth on its own, pausing a moment at each mark.

const PLAY_SECONDS = 5
const MARK_PAUSE_MS = 700
const playing = ref<string | null>(null)
let playFrame = 0
let playDir = 1
let lastTime = 0
let pauseUntil = 0

function stopPlay() {
  cancelAnimationFrame(playFrame)
  playing.value = null
}

function togglePlay(p: PlotParam) {
  if (playing.value === p.name) {
    stopPlay()
    return
  }
  stopPlay()
  playing.value = p.name
  playDir = valueOf(p) >= p.max ? -1 : 1
  lastTime = performance.now()
  playFrame = requestAnimationFrame(playTick)
}

function playTick(now: number) {
  const p = params.value.find(q => q.name === playing.value)
  if (!p) {
    stopPlay()
    return
  }
  const dt = Math.min(0.05, (now - lastTime) / 1000)
  lastTime = now
  if (now >= pauseUntil) {
    const from = valueOf(p)
    let v = from + (playDir * (p.max - p.min) * dt) / PLAY_SECONDS
    const crossed = (p.marks ?? []).find(m => (from - m) * (v - m) < 0 || (v === m && from !== m))
    if (crossed !== undefined) {
      v = crossed
      pauseUntil = now + MARK_PAUSE_MS
    }
    if (v >= p.max) [v, playDir] = [p.max, -1]
    if (v <= p.min) [v, playDir] = [p.min, 1]
    values[p.name] = v
  }
  playFrame = requestAnimationFrame(playTick)
}

// --- full screen -------------------------------------------------------------------

const isFull = ref(false)

function toggleFull() {
  const root = frame.value?.closest('.fplot')
  if (!root) return
  if (document.fullscreenElement) void document.exitFullscreen()
  else void root.requestFullscreen?.()
}

const onFullscreenChange = () => {
  isFull.value = !!document.fullscreenElement && !!frame.value && document.fullscreenElement.contains(frame.value)
  if (isFull.value) active.value = true
  scheduleDraw()
}

// --- explore mode ----------------------------------------------------------

function activate() {
  active.value = true
}

// A plain wheel scrolls the page, never the plot: stopping it here, on the
// way down, keeps it from reaching the chart's zoom handler. Ctrl/⌘ + wheel
// (which is also what a trackpad pinch sends) still zooms.
function onWheel(event: WheelEvent) {
  if (!event.ctrlKey && !event.metaKey) event.stopPropagation()
}

// Any press outside the plot puts the shield back.
const onPointerDown = (event: PointerEvent) => {
  if (active.value && frame.value && !frame.value.contains(event.target as Node)) active.value = false
}

onMounted(() => {
  observer = new ResizeObserver(([entry]) => {
    const w = Math.floor(entry!.contentRect.width)
    if (w && w !== width.value) {
      width.value = w
      scheduleDraw()
    }
  })
  if (frame.value) observer.observe(frame.value)
  document.addEventListener('pointerdown', onPointerDown, true)
  document.addEventListener('mouseover', onToneOver)
  document.addEventListener('fullscreenchange', onFullscreenChange)

  // A freshly inserted plot has no functions yet: open the form straight away.
  if (editable.value && !hasPlotContent(saved.value)) startEdit()
})

onBeforeUnmount(() => {
  cancelAnimationFrame(pending)
  observer?.disconnect()
  document.removeEventListener('pointerdown', onPointerDown, true)
  document.removeEventListener('mouseover', onToneOver)
  document.removeEventListener('fullscreenchange', onFullscreenChange)
  stopPlay()
  clear()
})
</script>

<style lang="scss">
.fplot {
  margin: 1rem 0;

  &__title {
    max-width: 760px;
    margin: 0 auto 6px;
    font-weight: 600;
    text-align: center;
  }

  &__frame {
    position: relative;
    // Past this a plot gets so wide it reads as a flat line, and
    // function-plot scales its text with the width.
    max-width: 760px;
    margin: 0 auto;
    min-height: 60px;
    border: 1px solid rgba(var(--v-theme-on-surface), 0.12);
    border-radius: 10px;
    overflow: hidden;
    color: rgba(var(--v-theme-on-surface), 0.75);
    background: rgb(var(--v-theme-surface));
  }

  &--selected &__frame {
    outline: 2px solid rgba(var(--v-theme-primary), 0.5);
  }

  &--active &__frame {
    border-color: rgba(var(--v-theme-primary), 0.6);
  }

  &__target {
    // Room for wide y-axis numbers; see AXIS_GUTTER.
    padding-left: 14px;

    // function-plot draws with hard-coded black in places; follow the theme.
    svg {
      overflow: visible;
      display: block;
      font-family: inherit;
    }

    // The library sets font-size = width / 50 on the root svg; CSS wins over
    // that attribute and keeps the pointer readout a normal size.
    svg.function-plot {
      font-size: 13px;
    }

    // d3-axis hard-codes 10px tick numbers on the axis group; far too small
    // to read at a glance.
    .axis {
      font-size: 13px;
    }

    .tick text {
      font-size: 13px;
      fill: currentColor;
    }

    .origin {
      stroke: currentColor;
      opacity: 0.35;
    }

    .tick line {
      stroke: currentColor;
      opacity: 0.12;
    }

    .domain {
      stroke: currentColor;
      opacity: 0.4;
    }

    .tip-x-line,
    .tip-y-line {
      stroke: currentColor;
    }

    .annotations path {
      stroke: currentColor;
      stroke-dasharray: 4 3;
      opacity: 0.55;
    }

    // Curves at 1px look scratchy; 2px reads as a drawn line. The tangent is
    // a helper, so it stays thinner and dashed.
    .graph path.line {
      stroke-width: 2.25px;
    }

    .derivative path.line {
      stroke-width: 1.5px;
      stroke-dasharray: 6 4;
    }

    .fplot-point {
      stroke: rgb(var(--v-theme-surface));
      stroke-width: 1.5px;
    }

    // Curve and point names: a halo in the background colour keeps them
    // readable where they cross grid lines or other curves.
    .fn-text {
      paint-order: stroke;
      stroke: rgb(var(--v-theme-surface));
      stroke-width: 3px;
    }
  }

  &__space {
    display: block;
    user-select: none;

    &--grab {
      cursor: grab;
      touch-action: none;

      &:active {
        cursor: grabbing;
      }
    }
  }

  // Same halo as the 2D labels, so names stay readable over grid and arrows.
  &__text3d {
    paint-order: stroke;
    stroke: rgb(var(--v-theme-surface));
    stroke-width: 3px;
    stroke-opacity: 1;
  }

  &__legend {
    max-width: 760px;
    margin: 6px auto 0;
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 4px 16px;
    font-size: 0.85rem;
  }

  &__legend-item {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }

  &__sliders {
    max-width: 760px;
    margin: 10px auto 0;
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: 10px 24px;
  }

  &__slider {
    display: flex;
    flex-direction: column;
    gap: 2px;
    flex: 1 1 200px;
    min-width: 0;
    font-size: 0.85rem;

    input[type='range'] {
      width: 100%;
      accent-color: rgb(var(--v-theme-primary));
      cursor: pointer;
    }
  }

  &__slider-name {
    display: flex;
    align-items: baseline;
    gap: 8px;

    code {
      font-size: 0.9em;
      font-variant-numeric: tabular-nums;
      color: rgba(var(--v-theme-on-surface), 0.75);
    }
  }

  &__slider-label {
    color: rgba(var(--v-theme-on-surface), 0.85);
  }

  // A ring on each tip that can be dragged.
  &__handle {
    position: absolute;
    width: 16px;
    height: 16px;
    margin: -8px 0 0 -8px;
    border: 2px solid;
    border-radius: 50%;
    opacity: 0.55;
    pointer-events: none;
    transition: transform 0.12s ease, opacity 0.12s ease;

    &--on {
      opacity: 1;
      transform: scale(1.35);
    }
  }

  &__frame--on-tip {
    cursor: grab;

    &:active {
      cursor: grabbing;
    }
  }

  &__coords {
    position: absolute;
    transform: translate(12px, -28px);
    padding: 2px 8px;
    border-radius: 6px;
    background: rgb(var(--v-theme-surface));
    border: 1px solid rgba(var(--v-theme-on-surface), 0.15);
    font-size: 0.78rem;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    pointer-events: none;
  }

  // Text in an arrow's colour is hovered: that arrow stands out, the rest fade.
  &__frame[data-hl] [data-c] {
    opacity: 0.22;
    transition: opacity 0.15s ease;
  }

  @for $i from 0 through 4 {
    &__frame[data-hl='#{$i}'] [data-c='#{$i}'] {
      opacity: 1;
      stroke-width: 3.5px;
    }
  }

  &__play {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 24px;
    height: 24px;
    margin-left: auto;
    border-radius: 50%;
    border: 1px solid rgba(var(--v-theme-on-surface), 0.2);
    background: transparent;
    color: rgb(var(--v-theme-primary));
    cursor: pointer;

    &:hover {
      background: rgba(var(--v-theme-primary), 0.1);
    }
  }

  // Full screen: the whole plot (title, sliders) fills the screen.
  &:fullscreen {
    padding: 20px 28px;
    overflow: auto;
    background: rgb(var(--v-theme-surface));
  }

  &:fullscreen &__frame,
  &:fullscreen &__title,
  &:fullscreen &__legend,
  &:fullscreen &__sliders {
    max-width: none;
  }

  &__marks {
    position: relative;
    display: block;
    height: 18px;
  }

  &__mark {
    position: absolute;
    top: 0;
    transform: translateX(-50%);
    padding: 0 3px;
    border: 0;
    background: transparent;
    color: rgba(var(--v-theme-on-surface), 0.55);
    font-size: 0.72rem;
    font-variant-numeric: tabular-nums;
    cursor: pointer;

    // A tick up to the track.
    &::before {
      content: '';
      position: absolute;
      left: 50%;
      top: -4px;
      width: 1px;
      height: 5px;
      background: currentColor;
    }

    &:hover,
    &--on {
      color: rgb(var(--v-theme-primary));
      font-weight: 600;
    }
  }

  &__slider-reset {
    flex: 0 0 auto;
  }

  &__swatch {
    display: inline-block;
    width: 16px;
    height: 3px;
    border-radius: 2px;

    &--dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
    }
  }

  &__message {
    padding: 1rem;
    font-size: 0.85rem;
    color: rgba(var(--v-theme-on-surface), 0.55);

    &--error {
      color: rgb(var(--v-theme-error));
      font-family: 'JetBrainsMono', monospace;
    }
  }

  &__shield {
    position: absolute;
    inset: 0;
    border: 0;
    padding: 0;
    background: transparent;
    cursor: pointer;
    display: flex;
    align-items: flex-end;
    justify-content: center;

    &:hover .fplot__hint,
    &:focus-visible .fplot__hint {
      opacity: 1;
    }
  }

  &__hint {
    margin-bottom: 10px;
    padding: 4px 10px;
    border-radius: 999px;
    font-size: 0.75rem;
    background: rgba(var(--v-theme-on-surface), 0.75);
    color: rgb(var(--v-theme-surface));
    opacity: 0;
    transition: opacity 0.15s ease;
  }

  &__tools {
    position: absolute;
    top: 6px;
    right: 6px;
    display: flex;
    gap: 4px;
  }

  &__tool {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 28px;
    height: 28px;
    border-radius: 6px;
    border: 1px solid rgba(var(--v-theme-on-surface), 0.12);
    background: rgb(var(--v-theme-surface));
    color: rgba(var(--v-theme-on-surface), 0.7);
    cursor: pointer;

    &:hover {
      background: rgba(var(--v-theme-on-surface), 0.06);
    }

    &--text {
      width: auto;
      gap: 4px;
      padding: 0 8px;
      font-size: 0.75rem;
    }
  }

  &__form {
    max-width: 760px;
    margin: 8px auto 0;
    padding: 10px 12px;
    border: 1px solid rgba(var(--v-theme-on-surface), 0.12);
    border-radius: 10px;
    display: flex;
    flex-direction: column;
    gap: 8px;
    font-size: 0.85rem;
  }

  &__row {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: flex-end;
  }

  &__field {
    display: flex;
    flex-direction: column;
    gap: 2px;
    flex: 1 1 70px;
    min-width: 0;

    &--wide {
      flex-basis: 100%;
    }

    span {
      font-size: 0.75rem;
      color: rgba(var(--v-theme-on-surface), 0.6);
    }

    input,
    textarea {
      border: 1px solid rgba(var(--v-theme-on-surface), 0.2);
      border-radius: 6px;
      padding: 4px 8px;
      background: rgba(var(--v-theme-on-surface), 0.03);
      color: inherit;
      font-family: 'JetBrainsMono', monospace;
      font-size: 0.85rem;
      outline: none;
      width: 100%;
      min-width: 0;
      box-sizing: border-box;

      &:focus {
        border-color: rgb(var(--v-theme-primary));
      }
    }

    textarea {
      resize: vertical;
    }
  }

  &__check {
    display: flex;
    align-items: center;
    gap: 6px;
    flex: 2 1 220px;
    padding-bottom: 6px;
  }

  &__help {
    margin: 0;
    font-size: 0.75rem;
    color: rgba(var(--v-theme-on-surface), 0.6);

    code {
      font-size: 0.95em;
    }
  }

  &__actions {
    display: flex;
    gap: 6px;
  }

  &__spacer {
    flex: 1;
  }

  &__btn {
    padding: 4px 12px;
    border-radius: 6px;
    border: 1px solid rgba(var(--v-theme-on-surface), 0.15);
    background: transparent;
    color: inherit;
    cursor: pointer;

    &:hover {
      background: rgba(var(--v-theme-on-surface), 0.06);
    }

    &--primary {
      background: rgb(var(--v-theme-primary));
      border-color: rgb(var(--v-theme-primary));
      color: rgb(var(--v-theme-on-primary));

      &:hover {
        background: rgba(var(--v-theme-primary), 0.85);
      }
    }

    &--danger {
      color: rgb(var(--v-theme-error));
    }
  }
}
</style>
