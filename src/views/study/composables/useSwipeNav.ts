// Swipe between cards on a touch screen: right for the previous card, left
// for the next, like turning pages. The card follows the finger while it
// moves and settles back when it's let go.
//
// Only a quick, clearly horizontal swipe counts, so scrolling a long answer
// up and down still works. A swipe that starts on something that has its own
// horizontal gesture (a plot, code, a wide table or formula, a slider) or on
// a button is left alone.

import { onBeforeUnmount, ref, watch, type Ref } from 'vue'

/** Shortest swipe that changes card, in pixels. */
export const SWIPE_MIN_PX = 60
/** Slowest swipe that still counts; past this it reads as a drag or a read. */
export const SWIPE_MAX_MS = 800

/** Things with their own horizontal gesture, or controls: a swipe starting on them is left alone. */
export const SWIPE_IGNORE_CARD = [
  '.fplot', // plots pan and have sliders
  'pre', '.cm-editor', // code scrolls sideways
  'table', '.tableWrapper', '.katex-display', // wide content scrolls sideways
  'input', 'textarea', 'button', '.v-btn', 'a',
  '[data-no-swipe]',
].join(', ')

/** For a list whose rows are table rows: only controls and drag grips are left alone. */
export const SWIPE_IGNORE_LIST = ['input', 'textarea', 'button', '.v-btn', 'a', '.drag-handle', '[data-no-swipe]'].join(', ')

/** What a finished touch means: a card change, or nothing. */
export const swipeDirection = (dx: number, dy: number, ms: number): 'prev' | 'next' | null => {
  if (ms > SWIPE_MAX_MS || Math.abs(dx) < SWIPE_MIN_PX) return null
  // Clearly sideways: a diagonal flick while scrolling isn't a page turn.
  if (Math.abs(dx) < 1.5 * Math.abs(dy)) return null
  return dx > 0 ? 'prev' : 'next'
}

export function useSwipeNav(
  target: Ref<HTMLElement | null | undefined>,
  go: { prev: () => void; next: () => void },
  ignore: string = SWIPE_IGNORE_CARD,
) {
  /** How far the card is dragged right now, in pixels (0 at rest). */
  const offset = ref(0)

  let start: { x: number; y: number; t: number } | null = null
  // Decided on the first few pixels of movement: sideways (swipe) or not (scroll).
  let sideways: boolean | null = null

  const reset = () => {
    start = null
    sideways = null
    offset.value = 0
  }

  const onStart = (e: TouchEvent) => {
    const touch = e.touches[0]
    if (e.touches.length !== 1 || !touch || (e.target as Element | null)?.closest(ignore)) return reset()
    start = { x: touch.clientX, y: touch.clientY, t: Date.now() }
    sideways = null
  }

  const onMove = (e: TouchEvent) => {
    const touch = e.touches[0]
    if (!start || !touch) return
    const [dx, dy] = [touch.clientX - start.x, touch.clientY - start.y]
    if (sideways === null && (Math.abs(dx) > 10 || Math.abs(dy) > 10)) sideways = Math.abs(dx) > Math.abs(dy)
    if (!sideways) return
    // Damped, so the card trails the finger instead of flying off.
    offset.value = dx * 0.5
    if (e.cancelable) e.preventDefault()
  }

  const onEnd = (e: TouchEvent) => {
    const touch = e.changedTouches[0]
    const begun = start
    const wasSideways = sideways
    reset()
    if (!begun || !touch || !wasSideways) return
    const direction = swipeDirection(touch.clientX - begun.x, touch.clientY - begun.y, Date.now() - begun.t)
    if (direction) go[direction]()
  }

  // The card element comes and goes (loading, editing), so follow it.
  const listen = (el: HTMLElement, on: boolean) => {
    const method = on ? 'addEventListener' : 'removeEventListener'
    el[method]('touchstart', onStart as EventListener, { passive: true } as AddEventListenerOptions)
    // Not passive: a sideways swipe must stop the page from scrolling sideways.
    el[method]('touchmove', onMove as EventListener, { passive: false } as AddEventListenerOptions)
    el[method]('touchend', onEnd as EventListener)
    el[method]('touchcancel', reset as EventListener)
  }

  watch(
    target,
    (el, old) => {
      if (old) listen(old, false)
      if (el) listen(el, true)
      reset()
    },
    { immediate: true }
  )
  onBeforeUnmount(() => {
    if (target.value) listen(target.value, false)
  })

  return { offset }
}
