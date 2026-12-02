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
         opens the numbers behind it. -->
    <v-menu open-on-hover open-on-click location="bottom end" :offset="8" :open-delay="120">
      <template #activator="{ props: menuProps }">
        <button v-bind="menuProps" type="button" class="dist" aria-label="Strength distribution">
          <div class="dist-bar">
            <template v-for="seg in distribution" :key="seg.tier">
              <div
                v-if="seg.count > 0"
                class="dist-seg"
                :class="`dist-${seg.tier}`"
                :style="{ flexGrow: seg.count }"
              />
            </template>
          </div>
        </button>
      </template>
      <div class="dist-panel">
        <div class="dist-panel-title">{{ cardCount }} cards by strength</div>
        <div v-for="seg in distribution" :key="seg.tier" class="dist-row" :class="{ 'dist-row-empty': !seg.count }">
          <span class="dist-dot" :class="`dist-${seg.tier}`" />
          <span class="dist-row-label">{{ seg.label }}</span>
          <span class="dist-row-track"><span class="dist-row-fill" :class="`dist-${seg.tier}`" :style="{ width: `${share(seg.count)}%` }" /></span>
          <span class="dist-row-count">{{ seg.count }}</span>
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
import { computed } from 'vue'
import { STRENGTH_TIERS, STRENGTH_TIER_META, type StrengthTier } from '@/utils/strength'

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
}>()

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
  cursor: pointer;
}

.dist:hover .dist-bar,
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

.dist-row {
  display: grid;
  grid-template-columns: 8px 70px 1fr 28px;
  align-items: center;
  gap: 10px;
  padding: 3px 0;
  font-size: 0.86rem;
  color: rgba(var(--v-theme-on-surface), 0.9);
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
  min-width: 4px;
  transition: flex-grow 0.4s ease;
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
