<template>
  <!-- An animated SVG picture (SMIL) with a small control bar: play/pause,
       start over, and a timeline to drag through the motion by hand. The bar
       stays out of sight until wanted: it shows over the picture's bottom edge
       on hover, or after a tap on touch screens (tap again to hide it). -->
  <div class="asvg" :class="{ 'asvg--bar': barShown }" data-no-swipe @click="onTap">
    <!-- eslint-disable-next-line vue/no-v-html -- sanitized in parse() -->
    <div ref="stage" class="asvg__stage" :aria-label="alt" role="img" v-html="markup" />
    <div v-if="cycle > 0" class="asvg__bar" contenteditable="false" @click.stop>
      <button type="button" class="asvg__play" :title="playing ? 'Pause' : 'Play'" @click="toggle">
        <v-icon size="18">{{ playing ? 'mdi-pause' : 'mdi-play' }}</v-icon>
      </button>
      <button type="button" class="asvg__btn" title="Start over" @click="restart">
        <v-icon size="16">mdi-restart</v-icon>
      </button>
      <input
        class="asvg__time"
        :style="{ '--fill': `${(position / cycle) * 100}%` }"
        type="range"
        min="0"
        :max="cycle"
        step="0.01"
        :value="position"
        aria-label="Animation time"
        @input="scrub(($event.target as HTMLInputElement).valueAsNumber)"
      />
      <span class="asvg__clock">{{ position.toFixed(1) }} / {{ cycle.toFixed(1) }} s</span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { decodeSvgDataUri } from '@/utils/animatedSvg'

const props = defineProps<{ src: string; alt?: string }>()

/** Plays this many cycles on its own, then stops on the last frame. */
const AUTOPLAY_CYCLES = 2

// Touch screens have no hover: a tap on the picture shows or hides the bar.
// That tap is kept from the card (a flashcard flips on any click); with a
// mouse, clicks pass through as before and hovering shows the bar.
const noHover = typeof window !== 'undefined' && window.matchMedia?.('(hover: none)').matches
const barShown = ref(false)
function onTap(event: MouseEvent) {
  if (!noHover || cycle.value <= 0) return
  event.stopPropagation()
  barShown.value = !barShown.value
}

/** Seconds in a "1.5s" / "1500ms" duration; 0 when unreadable. */
const seconds = (dur: string | null) => {
  const m = /^([\d.]+)(ms|s)?$/.exec(dur?.trim() ?? '')
  return m ? Number(m[1]) / (m[2] === 'ms' ? 1000 : 1) : 0
}

/** When an animation (or <set>) is over: its "begin" offset + dur × repeatCount. */
const endOf = (el: Element) => {
  const repeat = el.getAttribute('repeatCount')
  const times = repeat && repeat !== 'indefinite' ? Number(repeat) || 1 : 1
  return seconds(el.getAttribute('begin')) + seconds(el.getAttribute('dur')) * times
}

/**
 * The SVG made safe to put in the page (cards are user content: no scripts,
 * no event handlers, no outside links), and how long one cycle of it lasts.
 * Two kinds of picture:
 * - Loops (every animation starts at 0): each one is set to loop on its own
 *   and the cycle is the longest one, as before.
 * - Timelines (steps that start later, with begin="1.2s" or <set>): the
 *   cycle runs until the last step ends, and the whole picture starts over
 *   from 0 (timeline: true), so steps play in order and stay where they end.
 */
function parse(src: string): { markup: string; cycle: number; timeline: boolean } {
  const doc = new DOMParser().parseFromString(decodeSvgDataUri(src), 'image/svg+xml')
  const svg = doc.documentElement
  if (svg.nodeName !== 'svg') return { markup: '', cycle: 0, timeline: false }
  doc.querySelectorAll('script, foreignObject, iframe, object, embed').forEach(el => el.remove())
  const steps = [...doc.querySelectorAll('*')].filter(el => /^(animate|set$)/i.test(el.nodeName))
  const timeline = steps.some(el => el.nodeName.toLowerCase() === 'set' || seconds(el.getAttribute('begin')) > 0)
  let cycle = timeline ? Math.max(0, ...steps.map(endOf)) : 0
  doc.querySelectorAll('*').forEach(el => {
    for (const attr of [...el.attributes]) {
      const name = attr.name.toLowerCase()
      if (name.startsWith('on')) el.removeAttribute(attr.name)
      else if ((name === 'href' || name === 'xlink:href') && !attr.value.startsWith('#')) el.removeAttribute(attr.name)
    }
    if (!timeline && /^animate/i.test(el.nodeName)) {
      cycle = Math.max(cycle, seconds(el.getAttribute('dur')))
      el.setAttribute('repeatCount', 'indefinite')
      el.removeAttribute('fill')
    }
  })
  // Scale with the frame like an <img> would.
  svg.removeAttribute('width')
  svg.removeAttribute('height')
  svg.setAttribute('width', '100%')
  return { markup: new XMLSerializer().serializeToString(svg), cycle, timeline }
}

const parsed = computed(() => parse(props.src))
const markup = computed(() => parsed.value.markup)
const cycle = computed(() => parsed.value.cycle)
const timeline = computed(() => parsed.value.timeline)
/** Cycles a timeline picture has finished since it last started. */
let loops = 0

const stage = ref<HTMLElement | null>(null)
const playing = ref(true)
const position = ref(0)

const svgEl = () => stage.value?.querySelector('svg') as SVGSVGElement | null

let frame = 0
/** One frame of a timeline picture; false once it has stopped on its own. */
function tickTimeline(svg: SVGSVGElement, t: number): boolean {
  if (t < cycle.value) {
    position.value = t
    return true
  }
  loops++
  if (autoplaying && loops >= AUTOPLAY_CYCLES) {
    autoplaying = false
    pauseAt(cycle.value)
    return false
  }
  svg.setCurrentTime(0) // the whole picture starts over
  position.value = 0
  return true
}

function tick() {
  const svg = svgEl()
  if (svg && playing.value && cycle.value) {
    const t = svg.getCurrentTime()
    if (timeline.value) {
      if (!tickTimeline(svg, t)) return
      frame = requestAnimationFrame(tick)
      return
    }
    if (t >= AUTOPLAY_CYCLES * cycle.value && autoplaying) {
      // Done on its own: rest on the last frame of the last cycle.
      autoplaying = false
      pauseAt(cycle.value - 0.001)
      return
    }
    position.value = t % cycle.value
  }
  frame = requestAnimationFrame(tick)
}

/** Still counting the opening cycles; any touch of the controls ends that. */
let autoplaying = true

function pauseAt(t: number) {
  const svg = svgEl()
  if (!svg) return
  svg.pauseAnimations()
  svg.setCurrentTime(t)
  position.value = t
  playing.value = false
}

function play() {
  const svg = svgEl()
  if (!svg) return
  // From the last frame, a new play starts the motion over.
  if (position.value >= cycle.value - 0.01) svg.setCurrentTime(0)
  loops = 0
  svg.unpauseAnimations()
  playing.value = true
  cancelAnimationFrame(frame)
  frame = requestAnimationFrame(tick)
}

function toggle() {
  autoplaying = false
  if (playing.value) pauseAt(Math.min((svgEl()?.getCurrentTime() ?? 0) % (timeline.value ? Infinity : cycle.value), cycle.value))
  else play()
}

function restart() {
  autoplaying = false
  svgEl()?.setCurrentTime(0)
  position.value = 0
  play()
}

function scrub(t: number) {
  autoplaying = false
  pauseAt(t)
}

function start() {
  autoplaying = true
  loops = 0
  playing.value = true
  svgEl()?.setCurrentTime(0)
  svgEl()?.unpauseAnimations()
  cancelAnimationFrame(frame)
  frame = requestAnimationFrame(tick)
}

onMounted(start)
watch(markup, () => nextTick(start))
onBeforeUnmount(() => cancelAnimationFrame(frame))
</script>

<style scoped lang="scss">
@use '../../styles/range' as *;

.asvg {
  position: relative;
  line-height: normal;
}

.asvg__stage {
  line-height: 0;
}

.asvg__stage :deep(svg) {
  display: block;
  width: 100%;
  height: auto;
  border-radius: 10px;
}

/* A quiet strip over the picture's bottom edge: play, start over, the
   timeline, the time. Hidden until hovered (or tapped, on touch screens). */
.asvg__bar {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 14px 8px 4px;
  border-radius: 0 0 10px 10px;
  background: linear-gradient(to top, rgba(0, 0, 0, 0.55), transparent);
  /* The pictures are always dark, so the controls are light in both themes. */
  --v-theme-on-surface: 255, 255, 255;
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.18s ease;
}

.asvg:hover .asvg__bar,
.asvg:focus-within .asvg__bar,
.asvg--bar .asvg__bar {
  opacity: 1;
  pointer-events: auto;
}

@media (hover: none) {
  .asvg:hover:not(.asvg--bar) .asvg__bar {
    opacity: 0;
    pointer-events: none;
  }
}

.asvg__play,
.asvg__btn {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border-radius: 50%;
  color: rgba(var(--v-theme-on-surface), 0.6);
  cursor: pointer;
  transition: color 0.12s ease, background 0.12s ease;

  &:hover {
    background: rgba(var(--v-theme-on-surface), 0.07);
    color: rgb(var(--v-theme-on-surface));
  }
}

.asvg__play {
  color: rgba(var(--v-theme-on-surface), 0.85);
}

.asvg__time {
  @include nice-range;
  flex: 1;
  min-width: 0;
}

.asvg__clock {
  @include value-pill;
  flex: 0 0 auto;
  min-width: 64px;
  text-align: center;
}
</style>
