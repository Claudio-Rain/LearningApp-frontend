import { onMounted, onUnmounted, ref, watch } from 'vue'
import type { Router } from 'vue-router'
import { useStudyViewCollection } from './useStudyViewCollection'
import { getAllCardProgress, getAllLearningItems, getCollections, getLearningItem } from '@/database'
import { toCode } from '@/router/shortIds'

/*
 * After a while with nobody touching the app, it turns into a slideshow of the
 * cards: it opens Study (with the collections last studied) in presentation
 * mode. Like a screensaver, the first touch afterwards only wakes it up.
 */

export const IDLE_PRESENT_MS = 5 * 60 * 1000
/** Sent to an open Study view, which starts presenting. */
export const IDLE_PRESENT_EVENT = 'app:idle-present'
/** Query flag telling Study to start presenting once its cards are loaded. */
export const IDLE_PRESENT_QUERY = 'present'

// Not 'scroll': the page can scroll by itself (smooth scrolling, a list
// settling), and a person scrolling already sends wheel, touch or key events.
const ACTIVITY_EVENTS = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const
const CHECK_EVERY_MS = 15_000

/**
 * True while leaving the page could lose something: a dialog or menu is open,
 * the cursor is in a card editor, or a text box holds text that isn't saved
 * yet (bulk insert). An editor merely on screen doesn't count: on a computer
 * the collection page always shows its card in an editable editor, which
 * blocked the idle switch forever. Nor does an input merely having focus:
 * picking a collection leaves the cursor in the picker.
 */
export function isBusy(doc: Document = document): boolean {
  if (doc.querySelector('.v-overlay--active')) return true
  if ((doc.activeElement as HTMLElement | null)?.isContentEditable) return true
  return [...doc.querySelectorAll('textarea')].some(t => t.value.trim() !== '')
}

/**
 * The collections Study last opened with (full ids), so the idle switch comes
 * back to that same deck: all of "2 Numbers", not just the sub-collection the
 * last card sits in.
 */
const LAST_STUDY_KEY = 'lastStudyCollectionIds'
export const rememberLastStudy = (ids: string[]) => {
  if (ids.length) localStorage.setItem(LAST_STUDY_KEY, JSON.stringify(ids))
}

/** The remembered deck, if every collection in it still exists. */
async function rememberedStudy(): Promise<string[] | undefined> {
  try {
    const ids: unknown = JSON.parse(localStorage.getItem(LAST_STUDY_KEY) ?? 'null')
    if (!Array.isArray(ids) || !ids.length) return undefined
    const existing = new Set((await getCollections()).map(c => c.id))
    return ids.every(id => existing.has(id)) ? ids : undefined
  } catch {
    return undefined
  }
}

/**
 * Nothing remembered on this browser: the top-level collection holding the
 * card reviewed most recently (from the synced progress), so it presents the
 * whole deck the card belongs to.
 */
export async function lastStudiedCollection(): Promise<string | undefined> {
  const recent = (await getAllCardProgress())
    .filter(p => p.last_reviewed_at)
    .sort((a, b) => Date.parse(b.last_reviewed_at) - Date.parse(a.last_reviewed_at))
  const parents = new Map((await getCollections()).map(c => [c.id, c.parentId]))
  // A few tries: the newest card may have been deleted since.
  for (const p of recent.slice(0, 5)) {
    let id = (await getLearningItem(p.learning_item_id))?.collectionId
    if (!id) continue
    for (let up = parents.get(id); up && parents.has(up); up = parents.get(id)) id = up
    return id
  }
  return undefined
}

/**
 * Off unless turned on in Study Options. Kept in this browser only, and
 * applied at once (no Save needed).
 */
const ENABLED_KEY = 'idlePresentation'
export const idlePresentationEnabled = ref(localStorage.getItem(ENABLED_KEY) === 'on')
watch(idlePresentationEnabled, on => {
  if (on) localStorage.setItem(ENABLED_KEY, 'on')
  else localStorage.removeItem(ENABLED_KEY)
})

/**
 * The page the idle switch left to open Study, so waking up goes back there
 * (like a screensaver) instead of leaving you on Study. Taken once.
 */
let returnTo: string | undefined
export const takeIdleReturn = (): string | undefined => {
  const path = returnTo
  returnTo = undefined
  return path
}

export function useIdlePresentation(router: Router): void {
  const { studyViewCollectionIds } = useStudyViewCollection()
  let lastActivity = Date.now()
  let check: ReturnType<typeof setInterval> | undefined
  const touch = () => { lastActivity = Date.now() }
  // The mouse crossing the window while another app has the focus (working in
  // VS Code next to it) isn't using the app: it kept the idle timer from ever
  // running out.
  const onMove = () => { if (document.hasFocus()) touch() }
  // Unlocking the phone or bringing the window back: it used to present right
  // then, so the app jumped to Study just as you came back to use it.
  const onVisible = () => { if (!document.hidden) touch() }

  const tick = () => {
    // Not on a shared card's page: someone may be reading it, and it isn't the app.
    if (!idlePresentationEnabled.value || router.currentRoute.value.meta.public) return touch()
    if (Date.now() - lastActivity < IDLE_PRESENT_MS) return
    // Hidden tab (another window covering it counts on Windows): nobody is
    // watching, so no slideshow. Showing again is someone coming back (see
    // onVisible), not a cue to jump to Study the moment they return.
    if (document.hidden) return
    // Busy: try again after another idle stretch.
    if (isBusy()) {
      console.info('[idle] not presenting: busy')
      return touch()
    }
    touch()
    if (router.currentRoute.value.name === 'study') window.dispatchEvent(new Event(IDLE_PRESENT_EVENT))
    else void openStudy()
  }

  /**
   * Opens Study on the deck studied last on this browser; else the deck of the
   * card reviewed last (synced, so any browser has it); else the Study View
   * selection; else any collection that has cards.
   */
  const openStudy = async () => {
    const query = { [IDLE_PRESENT_QUERY]: '1' }
    returnTo = router.currentRoute.value.fullPath
    const remembered = await rememberedStudy()
    if (remembered) return router.push({ name: 'study', params: { id: remembered.map(toCode).join(',') }, query })
    const collectionId = await lastStudiedCollection()
    if (collectionId) return router.push({ name: 'study', params: { id: toCode(collectionId) }, query })
    if (studyViewCollectionIds.value.length) return router.push({ name: 'study', query })
    const any = (await getAllLearningItems())[0]?.collectionId
    if (any) return router.push({ name: 'study', params: { id: toCode(any) }, query })
    returnTo = undefined
    console.info('[idle] not presenting: no cards on this device')
  }

  onMounted(() => {
    for (const e of ACTIVITY_EVENTS) window.addEventListener(e, touch, { capture: true, passive: true })
    window.addEventListener('pointermove', onMove, { capture: true, passive: true })
    document.addEventListener('visibilitychange', onVisible)
    check = setInterval(tick, CHECK_EVERY_MS)
  })
  onUnmounted(() => {
    for (const e of ACTIVITY_EVENTS) window.removeEventListener(e, touch, { capture: true })
    window.removeEventListener('pointermove', onMove, { capture: true })
    document.removeEventListener('visibilitychange', onVisible)
    clearInterval(check)
  })
}
