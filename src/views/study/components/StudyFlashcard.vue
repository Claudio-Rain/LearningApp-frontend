<template>
  <div class="flashcard-wrapper" :class="{ smooth }">
    <!-- While presenting, a new card fades in where the last one faded out;
         studying by hand, it swaps at once so no time is lost. By hand the
         card keeps one key, so the Transition never runs: turning its CSS off
         instead (css=false on an out-in Transition) broke Vue's patching and
         left Study stuck on the second card. -->
    <Transition name="card-swap" mode="out-in">
    <div :key="smooth ? item.id : 'card'" class="flashcard" :class="{ flipped, 'flashcard--fit': hasPad }" @click="emit('flip')">
      <!-- Front (question) -->
      <div class="card-side front">
        <div class="card-content">
          <TiptapDisplay
            v-if="item.titleContent"
            class="title-display title-display--rich"
            :content="item.titleContent"
          />
          <MathText v-else tag="h2" class="title-display" :text="item.title" />
        </div>
      </div>

      <!-- Back (answer) -->
      <div class="card-side back">
        <div v-if="flipped" class="card-content">
          <TiptapDisplay :content="item.content || EMPTY_DOC" />
        </div>
      </div>
    </div>
    </Transition>

    <!-- Cards marked with a drawPad (Persian short words) get a pad under the
         card to write the answer by hand. It stays once the card is turned, to
         compare; keyed by card, so the next one starts blank. -->
    <DrawPad v-if="hasPad" :key="item.id" class="study-pad" />

    <!-- Always laid out, only hidden on the question: when it came and went,
         the card above changed height and its centred question jumped. Under a
         pad they take no room until the card is turned: the pad already squeezes
         the question, and an empty slot under it cut the question's picture off. -->
    <div
      class="ratings"
      :class="{ 'ratings--hidden': !flipped, 'ratings--collapsed': hasPad && !flipped }"
      :inert="!flipped"
    >

      <div class="rating-buttons" @pointermove="onHover($event, true)" @pointerleave="onHover($event, false)">
        <v-btn
          v-for="r in RATING_BUTTONS"
          :key="r.label"
          :color="r.color"
          variant="tonal"
          size="large"
          @click="emit('rate', r.ease)"
        >
          <v-icon start>{{ r.icon }}</v-icon>
          {{ r.label }}
        </v-btn>
      </div>

      <!-- Shortcuts that move a card all the way in one rating, instead of
           nudging it 0.10-0.15 at a time. -->
      <div class="jump-row" @pointermove="onHover($event, true)" @pointerleave="onHover($event, false)">
        <v-btn color="grey-darken-1" variant="text" size="small" title="Reset strength to 0 (press 0)" @click="emit('rate', EASE.reset)">
          <v-icon start size="18">mdi-restart</v-icon>
          Start over
        </v-btn>
        <v-btn color="success" variant="text" size="small" title="Mark as fully mastered (press 9)" @click="emit('rate', EASE.learned)">
          <v-icon start size="18">mdi-check-all</v-icon>
          Learned
        </v-btn>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import TiptapDisplay from '@/shared/components/TiptapDisplay.vue'
import MathText from '@/shared/components/MathText.vue'
import DrawPad from '@/views/study/components/DrawPad.vue'
import { computed } from 'vue'
import { EASE, RATING_BUTTONS } from '../ratings'
import type { StudyItem } from '../types'

const props = defineProps<{
  item: StudyItem
  flipped: boolean
  /** Fade between sides and cards (presentation mode); otherwise switch instantly. */
  smooth?: boolean
}>()

const emit = defineEmits<{
  flip: []
  rate: [ease: number]
  /** The mouse is over the ratings (true) or has left them (false). */
  'rating-hover': [over: boolean]
}>()

// Mouse only: a tap fires pointer events with no leave to match. Movement, not
// enter: the ratings appearing under a resting mouse fire pointerenter too, and
// that held a presentation on its first card for as long as the mouse sat there.
const onHover = (e: PointerEvent, over: boolean) => {
  if (e.pointerType === 'mouse') emit('rating-hover', over)
}

const EMPTY_DOC = { type: 'doc', content: [] }

const hasPad = computed(() => !!props.item.content?.content?.some(n => n.type === 'drawPad'))
</script>

<style scoped>
.flashcard-wrapper {
  display: flex;
  flex-direction: column;
  align-items: center;
  /* Edge to edge, so the card's scrollbar sits at the window's edge; the
     content itself is kept to a readable width by .card-content's padding. */
  width: 100%;
  gap: 8px;
  flex: 1;
  min-height: 0;
  padding: 4px 0;
  --side-gap: 16px;
  --content-max: 1168px;
}

.rating-buttons,
.jump-row,
.study-pad {
  width: calc(100% - 2 * var(--side-gap));
  max-width: var(--content-max);
}

/* With a pad, the card is only as tall as its content and the card + pad pair
   sits centred in the room above the ratings, so you write right under the
   question instead of at the bottom of the screen. Both sides share one grid
   cell, so the card is as tall as the taller side and never jumps on flip. */
.flashcard--fit {
  flex: 0 1 auto;
  min-height: 0;
  margin-top: auto;
  display: grid;
  grid-template-rows: minmax(0, 1fr);
}

.flashcard--fit .card-side {
  position: static;
  grid-area: 1 / 1;
  height: auto;
  min-height: 0;
}

.study-pad {
  max-width: 600px;
  margin-bottom: auto;
}

.flashcard {
  width: 100%;
  flex: 1;
  background: rgb(var(--v-theme-surface));
  border-radius: 12px;
  position: relative;
  cursor: pointer;
  min-height: 120px;
}

.card-side {
  position: absolute;
  width: 100%;
  height: 100%;
  padding: 0;
  display: flex;
  flex-direction: column;
  justify-content: center;
  border-radius: 12px;
  background: rgb(var(--v-theme-surface));
}

/* Presenting, turning the card crossfades the sides, the incoming one settling
   up a few pixels, rather than cutting from question to answer. */
.smooth .card-side {
  transition: opacity 0.45s ease, transform 0.45s cubic-bezier(0.22, 1, 0.36, 1);
}

.front {
  z-index: 2;
}

.back {
  color: inherit;
  opacity: 0;
  z-index: 1;
}

.smooth .back {
  transform: translateY(8px);
}

.flashcard.flipped .front {
  opacity: 0;
  z-index: 1;
}

.smooth .flashcard.flipped .front {
  transform: translateY(-4px);
}

.flashcard.flipped .back {
  opacity: 1;
  transform: none;
  z-index: 2;
}

.card-swap-enter-active {
  transition: opacity 0.4s ease, transform 0.4s cubic-bezier(0.22, 1, 0.36, 1);
}

.card-swap-leave-active {
  transition: opacity 0.22s ease;
}

.card-swap-enter-from {
  opacity: 0;
  transform: translateY(10px);
}

.card-swap-leave-to {
  opacity: 0;
}

.ratings {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  width: 100%;
}

.ratings--hidden {
  opacity: 0;
  visibility: hidden;
}

.ratings--collapsed {
  display: none;
}

/* Presenting, they fade in after the answer and out quickly. */
.smooth .ratings {
  transition: opacity 0.35s ease 0.1s, visibility 0s linear 0s;
}

.smooth .ratings--hidden {
  transition: opacity 0.15s ease, visibility 0s linear 0.15s;
}

@media (prefers-reduced-motion: reduce) {
  .smooth .card-side,
  .card-swap-enter-active,
  .card-swap-leave-active,
  .smooth .ratings,
  .smooth .ratings--hidden {
    transition: none;
  }
}

.card-content {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  font-size: 1.2rem;
  line-height: 1.4;
  /* Centres the content at --content-max wide; the scroll area stays full width. */
  padding-inline: max(var(--side-gap), calc((100% - var(--content-max)) / 2));
}

.title-display {
  margin: auto;
  font-size: clamp(1.1rem, 3vw, 2rem);
  font-weight: 500;
  letter-spacing: -0.012em;
  line-height: 1.3;
  color: rgba(var(--v-theme-on-surface), 0.87);
  text-align: center;
  word-break: break-word;
}

/* A rich title keeps the heading type scale for its prose, but a code block or
   an image inside it reads as content and gets its own size and alignment. */
.title-display--rich {
  width: 100%;
}

.title-display--rich :deep(p) {
  font-size: inherit;
  font-weight: inherit;
  margin: 0.25rem 0;
}

.title-display--rich :deep(pre) {
  font-size: 0.85rem;
  font-weight: 400;
  text-align: left;
  margin: 0.75rem 0;
}

/* Multiple-choice options: the question stays a heading, the options read as
   body text on soft tiles, left-aligned and lettered A, B, C, D. */
.title-display--rich :deep(ol) {
  list-style: upper-alpha inside;
  max-width: 40rem;
  margin: 1rem auto 0;
  padding: 0;
  text-align: left;
}

.title-display--rich :deep(li) {
  font-size: 1.05rem;
  font-weight: 400;
  line-height: 1.45;
  margin: 0.45rem 0;
  padding: 0.55rem 0.9rem;
  border-radius: 8px;
  background: rgba(var(--v-theme-on-surface), 0.05);
}

.title-display--rich :deep(li p) {
  display: inline;
  font-size: inherit;
  font-weight: inherit;
}

.title-display--rich :deep(li::marker) {
  font-weight: 600;
  color: rgba(var(--v-theme-on-surface), 0.5);
}

.title-display--rich :deep(img) {
  display: block;
  max-width: 100%;
  height: auto;
  margin: 0.5rem auto;
  border-radius: 6px;
}

.rating-buttons {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 8px;
}

@media (min-width: 700px) {
  .rating-buttons {
    grid-template-columns: repeat(4, 1fr);
  }
}

.jump-row {
  display: flex;
  justify-content: center;
  gap: 12px;
}

.jump-row .v-btn {
  text-transform: none;
  letter-spacing: normal;
}

@media (max-width: 600px) {
  .flashcard-wrapper {
    padding: 8px 0;
    --side-gap: 12px;
  }

  .title-display {
    font-size: 1.3rem;
  }

  /* One row of four, icon over label: the 2×2 grid took a third of the screen. */
  .rating-buttons {
    grid-template-columns: repeat(4, 1fr);
    gap: 6px;
  }

  .rating-buttons .v-btn {
    height: 54px;
    padding: 0 4px;
    min-width: 0;
    font-size: 0.72rem;
    letter-spacing: normal;
    text-transform: none;
  }

  .rating-buttons .v-btn :deep(.v-btn__content) {
    flex-direction: column;
    gap: 2px;
    white-space: nowrap;
  }

  .rating-buttons .v-btn :deep(.v-icon) {
    margin: 0;
  }

  .jump-row {
    gap: 4px;
  }

  /* The answer at a phone's reading size: the desktop's 1.2rem, plus KaTeX's
     own 21% bump on formulas, packed the screen edge to edge. Smaller type,
     more line spacing and air between paragraphs. */
  .card-content {
    scrollbar-width: thin;
    font-size: 1.02rem;
    line-height: 1.6;
    /* The bottom padding matches the fade below, so the last line, scrolled
       into view, is never under it. */
    padding-top: 4px;
    padding-bottom: 28px;
    --side-gap: 18px;
  }

  .card-content :deep(.katex) {
    font-size: 1.08em;
  }

  /* Step headings keep their own spacing (richContent.scss). */
  .card-content :deep(.ProseMirror p:not(.step-heading)) {
    margin: 0.6rem 0;
  }

  .card-content :deep(.ProseMirror h1),
  .card-content :deep(.ProseMirror h2),
  .card-content :deep(.ProseMirror h3) {
    line-height: 1.3;
    margin: 1.1rem 0 0.4rem;
  }

  /* The answer fades out above the buttons instead of running into them. */
  .back .card-content {
    mask-image: linear-gradient(to bottom, #000 calc(100% - 28px), transparent);
  }

  .rating-buttons {
    padding-top: 4px;
  }
}
</style>
