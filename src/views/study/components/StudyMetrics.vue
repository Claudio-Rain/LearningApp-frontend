<template>
  <div class="study-metrics">
    <div class="timer-ring-wrap" title="Time left on this card">
      <span class="timer-label" :class="{ 'timer-label-low': timerLow }">{{ timeLabel }}</span>
      <svg class="timer-ring" viewBox="0 0 36 36">
        <circle class="timer-ring-bg" cx="18" cy="18" :r="RING_RADIUS" />
        <circle
          class="timer-ring-fill"
          :class="{ 'timer-low': timerLow }"
          cx="18"
          cy="18"
          :r="RING_RADIUS"
          :stroke-dasharray="RING_CIRCUMFERENCE"
          :stroke-dashoffset="ringOffset"
        />
      </svg>
    </div>
    <div class="metric-group">
      <!-- A phone gets the short labels and drops the session total, so the
           metrics stay one line. -->
      <span class="metric" title="Revisions today, across all cards">
        <v-icon size="14">mdi-flash-outline</v-icon>{{ attemptsToday }}
        <span class="label-long">revisions today</span><span class="label-short">today</span>
      </span>
      <span class="metric-sep">·</span>
      <span class="metric" title="Revisions of this card">
        <v-icon size="14">mdi-refresh</v-icon>{{ currentAttempts }}
        <span class="label-long">revisions of this card</span><span class="label-short">this card</span>
      </span>
      <span class="metric-sep metric-total">·</span>
      <span class="metric metric-total" :title="`${totalRevisions} revisions across the ${cardCount} cards loaded — avg ${avgRevisions} per card`">
        <v-icon size="14">mdi-history</v-icon>{{ totalRevisions }} revisions / {{ cardCount }} cards · avg {{ avgRevisions }}
      </span>
    </div>
    <!-- The bar splits the cards by strength; hovering it (tapping on a phone)
         opens the numbers behind it. Dragging across it zooms the session into
         those tiers, and a click zooms back out; nothing announces it. The
         panel's rows take the same drag, or a tap for a single tier. -->
    <v-menu v-model="panelOpen" :open-on-hover="hovering" :open-on-click="false" location="bottom end" :offset="8" :open-delay="120">
      <template #activator="{ props: menuProps }">
        <button
          v-bind="menuProps"
          type="button"
          class="dist"
          :class="{ 'is-zoomed': focusedTiers, 'is-dragging': drag }"
          aria-label="Strength distribution"
          @pointerenter="hovering = $event.pointerType === 'mouse'"
          @pointerdown="startDrag($event, 'x')"
          @pointermove="moveDrag"
          @pointerup="endDrag"
          @pointercancel="drag = null"
          @click="onBarClick"
        >
          <div class="dist-bar">
            <template v-for="seg in distribution" :key="seg.tier">
              <div
                v-if="seg.count > 0"
                class="dist-seg"
                :class="[`dist-${seg.tier}`, { 'is-out': isOut(seg.tier) }]"
                :data-tier="seg.tier"
                :style="{ flexGrow: focusedTiers && !focusedTiers.includes(seg.tier) ? 0 : seg.count }"
              />
            </template>
          </div>
        </button>
      </template>
      <div class="dist-panel">
        <div class="dist-panel-title">{{ panelTitle }}</div>
        <div
          class="dist-rows"
          @pointerdown="startDrag($event, 'y')"
          @pointermove="moveDrag"
          @pointerup="endDrag"
          @pointercancel="drag = null"
        >
          <button
            v-for="seg in distribution"
            :key="seg.tier"
            type="button"
            class="dist-row"
            :class="{ 'dist-row-empty': !seg.count, 'is-out': isOut(seg.tier) }"
            :data-tier="seg.tier"
            @click="onRowClick($event, seg.tier)"
          >
            <span class="dist-dot" :class="`dist-${seg.tier}`" />
            <span class="dist-row-label">{{ seg.label }}</span>
            <span class="dist-row-track"><span class="dist-row-fill" :class="`dist-${seg.tier}`" :style="{ width: `${share(seg.count)}%` }" /></span>
            <span class="dist-row-count">{{ seg.count }}</span>
          </button>
        </div>
        <div class="dist-panel-foot">
          <template v-if="newLeft === 0">All studied at least once</template>
          <template v-else>{{ newLeft }} not studied yet</template>
        </div>
      </div>
    </v-menu>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { STRENGTH_TIERS, STRENGTH_TIER_META, type StrengthTier } from '@/utils/strength'
import { focusForSpan, tierSpan } from '../tierFocus'

const props = defineProps<{
  timeLeft: number
  totalSeconds: number
  attemptsToday: number
  currentAttempts: number
  totalRevisions: number
  cardCount: number
  /** Cards in this session's queue studied at least once. */
  studiedCount: number
  /** All cards in this session's queue. */
  queueCount: number
  tierCounts: Record<StrengthTier, number>
  /** The tiers the session is zoomed into; null for every card. */
  focusedTiers: StrengthTier[] | null
}>()

const emit = defineEmits<{ focus: [tiers: StrengthTier[] | null] }>()

// Countdown ring geometry: r=15.5 in a 36x36 viewBox.
const RING_RADIUS = 15.5
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS

const ringOffset = computed(() => RING_CIRCUMFERENCE * (1 - props.timeLeft / props.totalSeconds))
const timerLow = computed(() => props.timeLeft <= props.totalSeconds / 6)
const timeLabel = computed(() =>
  `${Math.floor(props.timeLeft / 60)}:${String(props.timeLeft % 60).padStart(2, '0')}`
)

const newLeft = computed(() => props.queueCount - props.studiedCount)

const tierTotal = computed(() => STRENGTH_TIERS.reduce((sum, t) => sum + props.tierCounts[t], 0))
const share = (count: number) => (tierTotal.value ? (count / tierTotal.value) * 100 : 0)

const avgRevisions = computed(() =>
  props.cardCount ? (props.totalRevisions / props.cardCount).toFixed(1) : '0'
)

// New cards — here meaning never attempted — get their own grey segment so the
// colored ones only compare revised cards.
const distribution = computed(() =>
  STRENGTH_TIERS.map(tier => ({
    tier,
    label: STRENGTH_TIER_META[tier].label,
    count: props.tierCounts[tier]
  }))
)

// --- Zooming into some tiers -----------------------------------------------

/** Pixels the pointer moves over the bar before a press counts as a drag. */
const DRAG_THRESHOLD = 4

interface Drag {
  axis: 'x' | 'y'
  start: number
  from: StrengthTier
  to: StrengthTier
  /** A press on the bar is a click until it moves; on a row it already picks. */
  picking: boolean
}
const drag = ref<Drag | null>(null)
const panelOpen = ref(false)
// Off for a finger: a hover menu closes itself at once when nothing hovers it.
const hovering = ref(true)
// The browser sends a click after a drag on the bar; it must not zoom out.
let draggedBar = false

const highlighted = computed(() =>
  drag.value?.picking ? tierSpan(drag.value.from, drag.value.to) : props.focusedTiers
)
const isOut = (tier: StrengthTier) => !!highlighted.value && !highlighted.value.includes(tier)

const panelTitle = computed(() => {
  if (!highlighted.value) return `${props.cardCount} cards by strength`
  const count = highlighted.value.reduce((sum, t) => sum + props.tierCounts[t], 0)
  return `${count} of ${props.cardCount} cards`
})

/** The tier under the pointer, or the closest one when it's past the ends or in a gap. */
const tierAt = (e: PointerEvent, axis: Drag['axis']): StrengthTier | undefined => {
  let closest: { tier: StrengthTier; distance: number } | undefined
  for (const el of (e.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('[data-tier]')) {
    const box = el.getBoundingClientRect()
    const [at, low, high] = axis === 'x' ? [e.clientX, box.left, box.right] : [e.clientY, box.top, box.bottom]
    const distance = Math.max(low - at, at - high, 0)
    if (!closest || distance < closest.distance) closest = { tier: el.dataset.tier as StrengthTier, distance }
  }
  return closest?.tier
}

const startDrag = (e: PointerEvent, axis: Drag['axis']) => {
  draggedBar = false
  if (e.button !== 0 || !e.isPrimary) return
  const tier = tierAt(e, axis)
  if (!tier) return
  ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  drag.value = { axis, start: axis === 'x' ? e.clientX : e.clientY, from: tier, to: tier, picking: axis === 'y' }
}

const moveDrag = (e: PointerEvent) => {
  const d = drag.value
  if (!d) return
  const at = d.axis === 'x' ? e.clientX : e.clientY
  if (!d.picking && Math.abs(at - d.start) < DRAG_THRESHOLD) return
  d.picking = true
  d.to = tierAt(e, d.axis) ?? d.to
}

const endDrag = () => {
  const d = drag.value
  drag.value = null
  if (!d?.picking) return
  draggedBar = d.axis === 'x'
  pick(tierSpan(d.from, d.to), d.axis === 'y')
}

/** Focus on a span of tiers. With `toggle`, picking the current one again zooms out. */
const pick = (span: StrengthTier[], toggle: boolean) => {
  const focus = focusForSpan(span, props.tierCounts)
  if (focus === undefined) return
  if (focus?.join() !== props.focusedTiers?.join()) emit('focus', focus)
  else if (toggle && focus) emit('focus', null)
}

const onBarClick = (e: MouseEvent) => {
  if (draggedBar) draggedBar = false
  else if (props.focusedTiers) emit('focus', null)
  // A mouse has already opened the panel by hovering; a tap or a key toggles it.
  else panelOpen.value = (e as PointerEvent).pointerType === 'mouse' || !panelOpen.value
}

// Pointer picks end in endDrag; this is Enter or Space on a row (detail 0).
const onRowClick = (e: MouseEvent, tier: StrengthTier) => {
  if (e.detail === 0) pick([tier], true)
}
</script>

<style scoped>
.study-metrics {
  display: flex;
  align-items: center;
  gap: 14px;
  width: 100%;
  flex-shrink: 0;
  padding: 2px 0;
}

/* The ring comes first and the time sits beside it, both kept small. */
.timer-ring-wrap {
  display: flex;
  flex-direction: row-reverse;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

.timer-ring {
  width: 22px;
  height: 22px;
  transform: rotate(-90deg);
}

.timer-ring-bg,
.timer-ring-fill {
  fill: none;
  stroke-width: 2.5;
}

.timer-ring-bg {
  stroke: rgba(var(--v-theme-on-surface), 0.08);
}

.timer-ring-fill {
  stroke: rgba(var(--v-theme-chartPositive), 0.85);
  stroke-linecap: round;
  transition: stroke-dashoffset 1s linear, stroke 0.5s;
}

.timer-ring-fill.timer-low {
  stroke: rgb(var(--v-theme-error));
}

.timer-label {
  font-size: 0.9rem;
  color: rgba(var(--v-theme-on-surface), 0.85);
  font-variant-numeric: tabular-nums;
  transition: color 0.5s;
  font-weight: 500;
  min-width: 2.2em;
}

.timer-label-low {
  color: rgb(var(--v-theme-error));
}

.metric-group {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  overflow: hidden;
}

.metric {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 0.86rem;
  font-weight: 500;
  color: rgba(var(--v-theme-on-surface), 0.75);
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
  cursor: default;
}

.metric .v-icon {
  color: rgba(var(--v-theme-on-surface), 0.5);
}

.metric-sep {
  color: rgba(var(--v-theme-on-surface), 0.3);
  font-size: 0.86rem;
}

/* A taller invisible hit area around the thin bar, so it's easy to hover or tap. */
.dist {
  display: flex;
  align-items: center;
  flex: 0 1 200px;
  min-width: 60px;
  margin-left: auto;
  padding: 10px 0;
  border: none;
  background: none;
  cursor: crosshair;
  /* A finger dragging here picks tiers instead of scrolling. */
  touch-action: none;
}

.dist.is-zoomed:not(.is-dragging) {
  cursor: zoom-out;
}

.dist:hover .dist-bar,
.dist.is-dragging .dist-bar,
.dist[aria-expanded='true'] .dist-bar {
  height: 6px;
}

.dist-panel {
  min-width: 240px;
  padding: 12px 14px 10px;
  border-radius: 10px;
  /* The app's own surface, lifted a touch so it stands off the page. */
  background:
    linear-gradient(rgba(var(--v-theme-on-surface), 0.05), rgba(var(--v-theme-on-surface), 0.05)),
    rgb(var(--v-theme-surface));
  border: 1px solid rgba(var(--v-theme-on-surface), 0.1);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.35);
  font-variant-numeric: tabular-nums;
}

.dist-panel-title {
  font-size: 0.8rem;
  font-weight: 600;
  color: rgba(var(--v-theme-on-surface), 0.7);
  margin-bottom: 8px;
}

.dist-rows {
  touch-action: none;
  user-select: none;
}

.dist-row {
  width: 100%;
  border: none;
  background: none;
  font-family: inherit;
  text-align: left;
  cursor: pointer;
  transition: opacity 0.15s ease;
  display: grid;
  grid-template-columns: 8px 70px 1fr 28px;
  align-items: center;
  gap: 10px;
  padding: 3px 0;
  font-size: 0.86rem;
  color: rgba(var(--v-theme-on-surface), 0.9);
}

.dist-row.is-out {
  opacity: 0.45;
}

.dist-row-empty {
  color: rgba(var(--v-theme-on-surface), 0.4);
}

.dist-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
}

.dist-row-track {
  height: 4px;
  border-radius: 2px;
  background: rgba(var(--v-theme-on-surface), 0.06);
  overflow: hidden;
}

.dist-row-fill {
  display: block;
  height: 100%;
  border-radius: 2px;
}

.dist-row-count {
  text-align: right;
  font-weight: 600;
}

.dist-panel-foot {
  margin-top: 8px;
  padding-top: 8px;
  border-top: 1px solid rgba(var(--v-theme-on-surface), 0.08);
  font-size: 0.8rem;
  color: rgba(var(--v-theme-on-surface), 0.65);
}

.dist-bar {
  display: flex;
  flex: 1 1 auto;
  height: 4px;
  transition: height 0.2s ease;
  border-radius: 2px;
  overflow: hidden;
  background: rgba(var(--v-theme-on-surface), 0.05);
}

.dist-seg {
  flex-basis: 0;
  /* Wide enough to start or end a drag on, even with a single card. */
  min-width: 8px;
  transition: flex-grow 0.4s ease, min-width 0.4s ease, opacity 0.15s ease;
}

.dist-seg.is-out {
  opacity: 0.3;
}

/* Zoomed in, the tiers left out stay as slivers at the ends: there's more. */
.is-zoomed .dist-seg.is-out {
  min-width: 4px;
}

.dist-seg + .dist-seg {
  margin-left: 2px;
}

.dist-new {
  background: rgb(var(--v-theme-barNew));
}

.dist-weak {
  background: rgb(var(--v-theme-barWeak));
}

.dist-fair {
  background: rgb(var(--v-theme-barFair));
}

.dist-good {
  background: rgb(var(--v-theme-barGood));
}

.dist-mastered {
  background: rgb(var(--v-theme-barMastered));
}

.label-short {
  display: none;
}

@media (max-width: 600px) {
  .study-metrics {
    gap: 8px;
  }

  .metric {
    font-size: 0.75rem;
  }

  .label-long,
  .metric-total {
    display: none;
  }

  .label-short {
    display: inline;
  }

  .metric-group {
    gap: 6px;
  }

  .dist {
    flex: 1 1 60px;
  }

  .timer-ring {
    width: 20px;
    height: 20px;
  }

  .timer-label {
    font-size: 0.75rem;
  }
}
</style>
