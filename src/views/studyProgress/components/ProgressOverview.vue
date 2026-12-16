<!-- ProgressOverview.vue -->
<!--
  The top of Study Progress: how much you know (one big number and one bar),
  then a few plain facts about how you've been studying lately.
-->
<template>
  <section class="overview">
    <div class="overview__main">
      <div class="overview__headline">
        <span class="overview__pct">{{ masteredPct }}%</span>
        <span class="overview__pct-label">mastered</span>
      </div>
      <div class="overview__sub">
        {{ tiers.mastered.toLocaleString() }} of {{ total.toLocaleString() }} cards are mastered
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
        <template v-for="tier in FILL_ORDER" :key="tier">
          <!-- Studied tiers open the list of their cards: "which ones are still only good?" -->
          <button
            v-if="tier !== 'new' && tiers[tier] > 0"
            type="button"
            class="overview__legend-item overview__legend-item--link"
            :class="{ 'is-open': openTier === tier }"
            :aria-expanded="openTier === tier"
            :title="`Show the ${STRENGTH_TIER_META[tier].label.toLowerCase()} cards`"
            @click="toggleTier(tier)"
          >
            <i class="overview__dot" :style="{ background: `rgb(var(--v-theme-${STRENGTH_TIER_META[tier].bar}))` }" />
            {{ STRENGTH_TIER_META[tier].label }} <b>{{ tiers[tier].toLocaleString() }}</b>
            <v-icon size="16">{{ openTier === tier ? 'mdi-chevron-up' : 'mdi-chevron-down' }}</v-icon>
          </button>
          <span v-else class="overview__legend-item">
            <i class="overview__dot" :style="{ background: `rgb(var(--v-theme-${STRENGTH_TIER_META[tier].bar}))` }" />
            {{ STRENGTH_TIER_META[tier].label }} <b>{{ tiers[tier].toLocaleString() }}</b>
          </span>
        </template>
      </div>

      <ul v-if="openTier && openCards.length" class="tier-cards">
        <li
          v-for="card in openCards"
          :key="card.id"
          class="tier-cards__row"
          role="button"
          tabindex="0"
          @click="emit('open-card', card)"
          @keydown.enter="emit('open-card', card)"
        >
          <MathText class="tier-cards__title" :text="card.title" />
          <span class="tier-cards__collection">{{ collectionTitle(card.collectionId) }}</span>
          <span class="tier-cards__pct">{{ Math.round(card.strength * 100) }}%</span>
        </li>
      </ul>
    </div>

    <div class="overview__side">
      <!-- Whether you'll make it, then what's done (first) next to what's left. -->
      <div class="goal" :class="{ 'goal--done': allMastered }">
        <template v-if="allMastered">
          <div class="goal__value">All mastered 🏆</div>
          <div class="goal__label">nothing left to master here</div>
        </template>
        <template v-else>
          <div v-if="finish" class="goal__status" :class="{ 'is-ok': onTrack }">
            {{ onTrack ? 'On track' : 'Behind your date' }} · done by {{ finish }}
          </div>
          <div class="goal__nums">
            <div class="goal__main">
              <div class="goal__value">{{ attempts.toLocaleString() }}</div>
              <div class="goal__label">revisions done so far</div>
            </div>
            <div class="goal__done">
              <div class="goal__done-value">{{ left.value }}</div>
              <div class="goal__label">{{ left.unit }} left to master every card</div>
            </div>
          </div>
        </template>
      </div>

      <!-- The plan in one sentence; the date in it is what you change. -->
      <p v-if="remaining > 0" class="plan">
        <template v-if="!plan.daysLeft">
          Your date
          <span class="plan__date-wrap">
            <button type="button" class="plan__date" title="Change the date" @click="openPicker">
              {{ format(deadlineDate, 'MMM d') }}<v-icon size="15">mdi-pencil-outline</v-icon>
            </button>
            <input ref="picker" type="date" class="plan__picker" tabindex="-1" :value="deadline" :min="todayIso" @change="onPick" />
          </span>
          has passed: pick a new one.
        </template>
        <template v-else>
          <template v-if="plan.finishAtPace">You do <b>{{ paceLabel }}</b> a day. </template>
          To finish by
          <span class="plan__date-wrap">
            <button type="button" class="plan__date" title="Change the date" @click="openPicker">
              {{ format(deadlineDate, 'MMM d') }}<v-icon size="15">mdi-pencil-outline</v-icon>
            </button>
            <input ref="picker" type="date" class="plan__picker" tabindex="-1" :value="deadline" :min="todayIso" @change="onPick" />
          </span>
          you need <b>{{ plan.perDay.toLocaleString() }}</b> a day<template v-if="finish && !onTrack">:
          <b>{{ shortfall.toLocaleString() }} more</b> than now</template>.
          <template v-if="!plan.finishAtPace"> Study a little and your pace shows up here.</template>
        </template>
      </p>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { format, parseISO } from 'date-fns'
import { STRENGTH_TIERS, STRENGTH_TIER_META, type ScoredTier, type StrengthTier } from '@/utils/strength'
import MathText from '@/shared/components/MathText.vue'
import type { DeadlinePlan, HardCard } from '../aggregation'

const props = defineProps<{
  tiers: Record<StrengthTier, number>
  /** Every revision made so far. */
  attempts: number
  /** Estimated revisions left until every card is mastered. */
  remaining: number
  /** `yyyy-MM-dd` the goal should be reached by. */
  deadline: string
  plan: DeadlinePlan
  /** The studied cards of each tier, weakest first, listed when its legend entry is clicked. */
  cardsByTier: Record<ScoredTier, HardCard[]>
  collectionTitle: (collectionId: string) => string
}>()

const emit = defineEmits<{ 'update:deadline': [value: string]; 'open-card': [card: HardCard] }>()

const openTier = ref<ScoredTier | null>(null)
const toggleTier = (tier: StrengthTier) => {
  if (tier === 'new') return
  openTier.value = openTier.value === tier ? null : tier
}
const openCards = computed(() => (openTier.value ? props.cardsByTier[openTier.value] : []))


const todayIso = format(new Date(), 'yyyy-MM-dd')
const deadlineDate = computed(() => parseISO(props.deadline))
const onTrack = computed(() => !!props.plan.finishAtPace && props.plan.finishAtPace <= deadlineDate.value)

// Averages under 10 keep a decimal, so a slow start doesn't read as 0.
const paceLabel = computed(() => {
  const p = props.plan.pace
  return p < 10 ? (Math.round(p * 10) / 10).toLocaleString() : Math.round(p).toLocaleString()
})
// The day you'd be done at your pace; the year only when it isn't this one.
const finish = computed(() => {
  const d = props.remaining > 0 ? props.plan.finishAtPace : undefined
  if (!d) return undefined
  return format(d, d.getFullYear() === new Date().getFullYear() ? 'MMM d' : 'MMM d, yyyy')
})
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
const allMastered = computed(() => total.value > 0 && props.tiers.mastered === total.value)
// What's left: revisions when there's enough history to project them, else cards.
const left = computed(() =>
  props.remaining > 0
    ? { value: props.remaining.toLocaleString(), unit: 'revisions' }
    : { value: (total.value - props.tiers.mastered).toLocaleString(), unit: 'cards' }
)
const masteredPct = computed(() => (total.value ? Math.round((props.tiers.mastered / total.value) * 100) : 0))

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

.overview__legend-item--link {
  padding: 2px 8px 2px 6px;
  margin: -2px -8px -2px -6px;
  border-radius: 8px;
  color: inherit;
  font: inherit;
  cursor: pointer;
}

.overview__legend-item--link:hover,
.overview__legend-item--link.is-open {
  background: rgba(var(--v-theme-on-surface), 0.06);
}

.tier-cards {
  list-style: none;
  margin: 12px 0 0;
  padding: 0;
  max-height: 260px;
  overflow-y: auto;
  border-top: 1px solid rgba(var(--v-theme-on-surface), 0.08);
}

.tier-cards__row {
  display: flex;
  align-items: baseline;
  gap: 12px;
  padding: 8px 4px;
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.06);
  cursor: pointer;
}

.tier-cards__row:hover {
  background: rgba(var(--v-theme-on-surface), 0.04);
}

.tier-cards__title {
  flex: 1;
  min-width: 0;
  font-size: 14px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tier-cards__collection {
  flex: 0 1 auto;
  max-width: 40%;
  font-size: 13px;
  color: rgba(var(--v-theme-on-surface), 0.75);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tier-cards__pct {
  font-size: 13px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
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

.goal__status {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 8px;
  font-size: 14px;
  font-weight: 600;
}

.goal__status::before {
  content: '';
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: rgb(var(--v-theme-warning));
}

.goal__status.is-ok::before {
  background: rgb(var(--v-theme-chartPositive));
}

.goal__value {
  font-size: 40px;
  font-weight: 700;
  line-height: 1.1;
  letter-spacing: -0.01em;
}

.goal__nums {
  display: flex;
  align-items: flex-start;
  gap: 16px;
}

.goal__main {
  flex: 1;
  min-width: 0;
}

.goal__done {
  flex: 0 1 auto;
  max-width: 45%;
  padding-left: 16px;
  border-left: 1px solid rgba(255, 255, 255, 0.25);
}

.goal__done-value {
  font-size: 26px;
  font-weight: 700;
  line-height: 1.1;
}

.goal__label {
  margin-top: 4px;
  font-size: 14px;
  line-height: 1.35;
  opacity: 0.92;
}

.plan {
  margin: 0;
  padding: 14px 18px;
  border-radius: 14px;
  background: rgba(var(--v-theme-on-surface), 0.04);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.08);
  font-size: 16px;
  line-height: 1.6;
  color: rgba(var(--v-theme-on-surface), 0.85);
}

.plan b {
  color: rgb(var(--v-theme-on-surface));
}

.plan__date-wrap {
  position: relative;
  display: inline-flex;
}

.plan__date {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 0 6px;
  border-radius: 8px;
  font-weight: 700;
  color: rgb(var(--v-theme-on-surface));
  background: rgba(var(--v-theme-on-surface), 0.08);
  transition: background 0.15s;
}

.plan__date:hover {
  background: rgba(var(--v-theme-on-surface), 0.14);
}

.plan__date .v-icon {
  opacity: 0.6;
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

@media (max-width: 900px) {
  .overview {
    grid-template-columns: 1fr;
  }
}

/* Phone: fewer nested paddings, so the boxes don't eat the width. */
@media (max-width: 600px) {
  .overview {
    gap: 20px;
    padding: 18px 16px;
  }

  .overview__pct {
    font-size: 48px;
  }

  .overview__sub {
    margin-bottom: 14px;
  }

  .overview__side {
    gap: 14px;
  }

  .goal {
    padding: 16px;
  }

  .goal__value {
    font-size: 34px;
  }

  .plan {
    padding: 12px 16px;
  }
}
</style>
