import { computed, onUnmounted, ref, watch, type Ref } from 'vue'
import type { JSONContent } from '@tiptap/vue-3'
import { extractText } from '@/utils/claude/text'
import type { StudyItem } from '../types'

export type PresentationPhase = 'question' | 'answer'

/** Slower to faster; 1 is the reading-time default. */
export const PRESENT_PACES = [0.5, 0.75, 1, 1.5, 2] as const
const PACE_KEY = 'presentPace'

const wordCount = (node?: JSONContent | string) => extractText(node).split(/\s+/).filter(Boolean).length

/**
 * Seconds each side of a card stays on screen. Question and answer get the
 * same time (the user wanted an even rhythm): whichever side takes longer to
 * read sets it, a few seconds to take it in plus reading time for its words.
 * `pace` above 1 shortens it, below 1 stretches it.
 */
export function cardSeconds(item: StudyItem, pace = 1): number {
  const question = Math.min(15, Math.max(4, 3 + wordCount(item.titleContent ?? item.title) * 0.35))
  const answer = Math.min(45, Math.max(6, 4 + wordCount(item.content) * 0.3))
  return Math.max(question, answer) / pace
}

const storedPace = (): number => {
  const n = Number(localStorage.getItem(PACE_KEY))
  return (PRESENT_PACES as readonly number[]).includes(n) ? n : 1
}

interface Options {
  item: Ref<StudyItem | undefined>
  flipped: Ref<boolean>
  /** True while something else has the user's attention (a dialog, a panel, the pointer on the ratings). */
  held: Ref<boolean>
  flip: () => void
  next: () => void
}

/**
 * Presentation mode: each card shows its question for a while, flips by itself
 * to the answer, then moves on. The user can still flip, rate or navigate at
 * any time; the presentation just picks up from wherever the card is now.
 */
export function usePresentation({ item, flipped, held, flip, next }: Options) {
  const active = ref(false)
  const pace = ref(storedPace())
  watch(pace, p => localStorage.setItem(PACE_KEY, String(p)))
  let elapsed = 0
  let last = 0
  let frame = 0
  // When the last flip / next was asked for; until the card or side changes,
  // it isn't asked again. Going past the last card reloads the deck, which
  // takes a moment: asking every frame meanwhile piled up dozens of reloads
  // and left the presentation stuck on the last card.
  let movedAt = 0
  const MOVE_RETRY_MS = 5000

  const phase = computed<PresentationPhase>(() => (flipped.value ? 'answer' : 'question'))
  /** Milliseconds the side on screen stays. */
  const duration = computed(() => (item.value ? cardSeconds(item.value, pace.value) * 1000 : 0))

  /**
   * The ring is a CSS animation, not redrawn from here every frame, so a heavy
   * answer can't make it stutter. Each restart bumps `ringKey` and starts it
   * `ringOffset` ms in, matching the time already spent on this side.
   */
  const ringKey = ref(0)
  const ringOffset = ref(0)
  const restartRing = () => {
    ringOffset.value = elapsed
    ringKey.value++
  }

  // Only keeps time; nothing on screen depends on it frame by frame.
  const tick = (now: number) => {
    frame = requestAnimationFrame(tick)
    // A long gap (tab in the background) counts as a short one, not a skip ahead.
    const delta = Math.min(now - last, 250)
    last = now
    if (held.value || document.hidden || !item.value) return
    elapsed += delta
    if (elapsed < duration.value) return
    if (movedAt && now - movedAt < MOVE_RETRY_MS) return
    movedAt = now
    // flip / next change the card or its side, and the watcher below starts the new phase.
    if (phase.value === 'question') flip()
    else next()
  }

  // A new card, or a side turned by hand or by the timer: its phase starts over.
  watch([() => item.value?.id, flipped], () => {
    elapsed = 0
    movedAt = 0
    restartRing()
  })
  // A pace change mid-side, or coming back to the tab: line the ring up again.
  watch(pace, restartRing)
  const onVisibility = () => { if (!document.hidden) restartRing() }
  document.addEventListener('visibilitychange', onVisibility)

  const stopTicking = () => {
    cancelAnimationFrame(frame)
    frame = 0
  }

  const toggle = () => {
    stopTicking()
    active.value = !active.value
    if (!active.value) return
    elapsed = 0
    restartRing()
    last = performance.now()
    frame = requestAnimationFrame(tick)
  }

  onUnmounted(() => {
    stopTicking()
    document.removeEventListener('visibilitychange', onVisibility)
  })

  return { active, held, pace, duration, ringKey, ringOffset, toggle }
}
