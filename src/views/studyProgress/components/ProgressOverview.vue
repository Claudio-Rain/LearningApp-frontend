<!-- ProgressOverview.vue -->
<!--
  The top of Study Progress: how much you know (one big number and one bar),
  then a few plain facts about how you've been studying lately.
-->
<template>
  <section class="overview">
    <div class="overview__main">
      <div class="overview__headline">
        <span class="overview__pct">{{ knownPct }}%</span>
        <span class="overview__pct-label">known well</span>
      </div>
      <div class="overview__sub">
        {{ known.toLocaleString() }} of {{ total.toLocaleString() }} cards are good or mastered
      </div>

      <div class="overview__bar" :title="barTitle">
        <template v-for="tier in FILL_ORDER" :key="tier">
          <div
            v-if="tiers[tier] > 0"
            class="overview__seg"
            :style="{ flexGrow: tiers[tier], background: `rgb(var(--v-theme-${STRENGTH_TIER_META[tier].bar}))` }"
          />
        </template>
      </div>
      <div class="overview__legend">
        <span v-for="tier in FILL_ORDER" :key="tier" class="overview__legend-item">
          <i class="overview__dot" :style="{ background: `rgb(var(--v-theme-${STRENGTH_TIER_META[tier].bar}))` }" />
          {{ STRENGTH_TIER_META[tier].label }} <b>{{ tiers[tier].toLocaleString() }}</b>
        </span>
      </div>
    </div>

    <div class="overview__side">
      <!-- The headline number of what's left: the goal to work down. -->
      <div v-if="remaining > 0" class="goal">
        <v-icon class="goal__icon" size="30">mdi-flag-checkered</v-icon>
        <div>
          <div class="goal__value">{{ remaining.toLocaleString() }}</div>
          <div class="goal__label">revisions to master every card</div>
        </div>
      </div>
      <div v-else-if="allMastered" class="goal goal--done">
        <v-icon class="goal__icon" size="30">mdi-trophy-outline</v-icon>
        <div>
          <div class="goal__value">All mastered</div>
          <div class="goal__label">nothing left to master here</div>
        </div>
      </div>
      <!-- Cards left, but too little history yet to project how many revisions. -->
      <div v-else class="goal">
        <v-icon class="goal__icon" size="30">mdi-flag-checkered</v-icon>
        <div>
          <div class="goal__value">{{ (total - tiers.mastered).toLocaleString() }}</div>
          <div class="goal__label">
            cards to master · revise a few more to estimate how many revisions
          </div>
        </div>
      </div>

      <!-- Deadline: pick a date, see what each day has to hold to make it. -->
      <div v-if="remaining > 0" class="plan">
        <div class="plan__head">
          <span class="plan__eyebrow">Finish by</span>
          <span class="plan__date-wrap">
            <button type="button" class="plan__date" title="Change the date" @click="openPicker">
              {{ format(deadlineDate, 'MMM d, yyyy') }}
              <v-icon size="15">mdi-pencil-outline</v-icon>
            </button>
            <input
              ref="picker"
              type="date"
              class="plan__picker"
              tabindex="-1"
              :value="deadline"
              :min="todayIso"
              @change="onPick"
            />
          </span>
          <span class="plan__days">
            {{ plan.daysLeft ? `${plan.daysLeft} ${plan.daysLeft === 1 ? 'day' : 'days'} left` : 'date has passed' }}
          </span>
        </div>

        <div class="plan__stats">
          <div>
            <div class="plan__num">{{ plan.perDay.toLocaleString() }}</div>
            <div class="plan__cap">revisions a day needed</div>
          </div>
          <div>
            <div class="plan__num plan__num--muted">{{ paceLabel }}</div>
            <div class="plan__cap">
              your average a day{{ plan.studySince ? ` since ${format(plan.studySince, 'MMM d')}` : '' }}
            </div>
          </div>
        </div>

        <div class="plan__meter" :title="`${paceLabel} of ${plan.perDay} a day`">
          <div class="plan__meter-fill" :class="{ 'is-ok': onTrack }" :style="{ width: `${meterPct}%` }" />
        </div>

        <div class="plan__verdict" :class="{ 'is-ok': onTrack }">
          <template v-if="!plan.finishAtPace">Study a little and your pace shows up here</template>
          <template v-else-if="onTrack">On track: at your pace you'd finish {{ format(plan.finishAtPace, 'MMM d, yyyy') }}</template>
          <template v-else>
            At your pace you'd finish {{ format(plan.finishAtPace, 'MMM d, yyyy') }} ·
            {{ shortfall.toLocaleString() }} more a day to make it
          </template>
        </div>
      </div>

      <div class="fact">
        <v-icon class="fact__icon" size="20">mdi-history</v-icon>
        <div>
          <div class="fact__value">{{ attempts.toLocaleString() }}</div>
          <div class="fact__label">revisions done so far</div>
        </div>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { format, parseISO } from 'date-fns'
import { STRENGTH_TIERS, STRENGTH_TIER_META, type StrengthTier } from '@/utils/strength'
import type { DeadlinePlan } from '../aggregation'

const props = defineProps<{
  tiers: Record<StrengthTier, number>
  /** Every revision made so far. */
  attempts: number
  /** Estimated revisions left until every card is mastered. */
  remaining: number
  /** `yyyy-MM-dd` the goal should be reached by. */
  deadline: string
  plan: DeadlinePlan
}>()

const emit = defineEmits<{ 'update:deadline': [value: string] }>()

const todayIso = format(new Date(), 'yyyy-MM-dd')
const deadlineDate = computed(() => parseISO(props.deadline))
const onTrack = computed(() => !!props.plan.finishAtPace && props.plan.finishAtPace <= deadlineDate.value)

// Averages under 10 keep a decimal, so a slow start doesn't read as 0.
const paceLabel = computed(() => {
  const p = props.plan.pace
  return p < 10 ? (Math.round(p * 10) / 10).toLocaleString() : Math.round(p).toLocaleString()
})
const meterPct = computed(() =>
  props.plan.perDay ? Math.min(100, (props.plan.pace / props.plan.perDay) * 100) : 100
)
const shortfall = computed(() => Math.max(1, Math.ceil(props.plan.perDay - props.plan.pace)))

// The date reads as text; clicking it opens the browser's own date picker.
const picker = ref<HTMLInputElement>()
const openPicker = () => picker.value?.showPicker()
const onPick = (e: Event) => {
  const value = (e.target as HTMLInputElement).value
  if (value) emit('update:deadline', value)
}

// Strongest first, so the bar reads as a fill: mastered and good grow from
// the left, new cards are what's still empty on the right.
const FILL_ORDER = [...STRENGTH_TIERS].reverse()

const total = computed(() => STRENGTH_TIERS.reduce((n, t) => n + props.tiers[t], 0))
const known = computed(() => props.tiers.good + props.tiers.mastered)
const allMastered = computed(() => total.value > 0 && props.tiers.mastered === total.value)
const knownPct =computed(() => (total.value ? Math.round((known.value / total.value) * 100) : 0))

const barTitle = computed(() =>
  FILL_ORDER.map(t => `${STRENGTH_TIER_META[t].label} ${props.tiers[t]}`).join(' · ')
)
</script>

<style scoped>
.overview {
  display: grid;
  grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr);
  gap: 28px;
  padding: 24px 28px;
  border-radius: 14px;
  background: rgb(var(--v-theme-surface));
  border: 1px solid rgba(var(--v-theme-on-surface), 0.08);
}

.overview__headline {
  display: flex;
  align-items: baseline;
  gap: 10px;
}

.overview__pct {
  font-size: 56px;
  font-weight: 700;
  line-height: 1;
  letter-spacing: -0.02em;
}

.overview__pct-label {
  font-size: 18px;
  color: rgba(var(--v-theme-on-surface), 0.7);
}

.overview__sub {
  margin: 8px 0 18px;
  font-size: 15px;
  color: rgba(var(--v-theme-on-surface), 0.6);
}

.overview__bar {
  display: flex;
  height: 12px;
  border-radius: 6px;
  overflow: hidden;
  background: rgba(var(--v-theme-on-surface), 0.06);
}

.overview__seg {
  flex-basis: 0;
  min-width: 4px;
}

.overview__seg + .overview__seg {
  margin-left: 2px;
}

.overview__legend {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 18px;
  margin-top: 12px;
  font-size: 14px;
  color: rgba(var(--v-theme-on-surface), 0.7);
}

.overview__legend-item {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.overview__legend-item b {
  color: rgba(var(--v-theme-on-surface), 0.9);
  font-weight: 600;
}

.overview__dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
}

.overview__side {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 20px;
}

.goal {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 18px 20px;
  border-radius: 14px;
  color: white;
  background: linear-gradient(135deg, rgb(var(--v-theme-gradientPurpleFrom)) 0%, rgb(var(--v-theme-gradientPurpleTo)) 100%);
  box-shadow: 0 8px 24px rgba(106, 27, 154, 0.25);
}

.goal--done {
  background: linear-gradient(135deg, rgb(var(--v-theme-chartPositiveMuted)) 0%, rgb(var(--v-theme-chartPositive)) 100%);
  box-shadow: none;
}

.goal__icon {
  flex-shrink: 0;
  padding: 10px;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.18);
  box-sizing: content-box;
}

.goal__value {
  font-size: 40px;
  font-weight: 700;
  line-height: 1;
  letter-spacing: -0.01em;
}

.goal__label {
  margin-top: 6px;
  font-size: 15px;
  opacity: 0.9;
}

.plan {
  padding: 16px 20px;
  border-radius: 14px;
  background: rgba(var(--v-theme-on-surface), 0.04);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.08);
}

.plan__head {
  display: flex;
  align-items: baseline;
  gap: 8px;
  font-size: 14px;
}

.plan__eyebrow {
  color: rgba(var(--v-theme-on-surface), 0.55);
}

.plan__date-wrap {
  position: relative;
}

.plan__date {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px;
  margin-left: -4px;
  border-radius: 8px;
  font-weight: 600;
  color: rgba(var(--v-theme-on-surface), 0.92);
  transition: background 0.15s;
}

.plan__date:hover {
  background: rgba(var(--v-theme-on-surface), 0.08);
}

.plan__date .v-icon {
  opacity: 0.5;
}

/* Only there to anchor the native picker under the date. */
.plan__picker {
  position: absolute;
  left: 0;
  bottom: 0;
  width: 100%;
  height: 0;
  opacity: 0;
  pointer-events: none;
}

.plan__days {
  margin-left: auto;
  font-size: 13px;
  color: rgba(var(--v-theme-on-surface), 0.5);
}

.plan__stats {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16px;
  margin-top: 14px;
}

.plan__num {
  font-size: 28px;
  font-weight: 700;
  line-height: 1.1;
  letter-spacing: -0.01em;
}

.plan__num--muted {
  color: rgba(var(--v-theme-on-surface), 0.6);
}

.plan__cap {
  margin-top: 4px;
  font-size: 13px;
  color: rgba(var(--v-theme-on-surface), 0.55);
}

.plan__meter {
  height: 6px;
  margin-top: 14px;
  border-radius: 3px;
  overflow: hidden;
  background: rgba(var(--v-theme-on-surface), 0.08);
}

.plan__meter-fill {
  height: 100%;
  border-radius: 3px;
  background: rgb(var(--v-theme-warning));
  transition: width 0.4s ease;
}

.plan__meter-fill.is-ok,
.plan__verdict.is-ok::before {
  background: rgb(var(--v-theme-chartPositive));
}

.plan__verdict {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 10px;
  font-size: 13px;
  color: rgba(var(--v-theme-on-surface), 0.7);
}

.plan__verdict::before {
  content: '';
  flex-shrink: 0;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: rgb(var(--v-theme-warning));
}

.fact {
  display: flex;
  align-items: flex-start;
  gap: 12px;
}

.fact__icon {
  margin-top: 4px;
  color: rgba(var(--v-theme-on-surface), 0.45);
}

.fact__value {
  font-size: 22px;
  font-weight: 650;
  line-height: 1.2;
}

.fact__label {
  font-size: 13px;
  color: rgba(var(--v-theme-on-surface), 0.55);
}

@media (max-width: 900px) {
  .overview {
    grid-template-columns: 1fr;
  }
}
</style>
