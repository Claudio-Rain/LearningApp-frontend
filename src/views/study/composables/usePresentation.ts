import { computed, onUnmounted, ref, watch, type Ref } from 'vue'
import type { JSONContent } from '@tiptap/vue-3'
import { extractText } from '@/utils/claude/text'
import type { StudyItem } from '../types'

export type PresentationPhase = 'question' | 'answer'

const TICK_MS = 100

const wordCount = (node?: JSONContent | string) => extractText(node).split(/\s+/).filter(Boolean).length

/**
 * Seconds a side stays on screen: a few to take it in, plus reading time for
 * its words, so a one-word question doesn't linger and a long answer isn't
 * cut off.
 */
export function phaseSeconds(item: StudyItem, phase: PresentationPhase): number {
  if (phase === 'question') {
    const words = wordCount(item.titleContent ?? item.title)
    return Math.min(15, Math.max(4, 3 + words * 0.35))
  }
  const words = wordCount(item.content)
  return Math.min(45, Math.max(6, 4 + words * 0.3))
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
  /** 0..1 through the side on screen now. */
  const progress = ref(0)
  let elapsed = 0
  let last = 0
  let interval: ReturnType<typeof setInterval> | null = null

  const phase = computed<PresentationPhase>(() => (flipped.value ? 'answer' : 'question'))

  const tick = () => {
    const now = performance.now()
    const delta = now - last
    last = now
    if (held.value || document.hidden || !item.value) return
    elapsed += delta
    const duration = phaseSeconds(item.value, phase.value) * 1000
    progress.value = Math.min(1, elapsed / duration)
    if (elapsed < duration) return
    // flip / next change the card or its side, and the watcher below starts the new phase.
    if (phase.value === 'question') flip()
    else next()
  }

  // A new card, or a side turned by hand or by the timer: its phase starts over.
  watch([() => item.value?.id, flipped], () => {
    elapsed = 0
    progress.value = 0
  })

  const stopTicking = () => {
    if (interval) clearInterval(interval)
    interval = null
  }

  const toggle = () => {
    stopTicking()
    active.value = !active.value
    if (!active.value) return
    elapsed = 0
    progress.value = 0
    last = performance.now()
    interval = setInterval(tick, TICK_MS)
  }

  onUnmounted(stopTicking)

  return { active, progress, held, toggle }
}
