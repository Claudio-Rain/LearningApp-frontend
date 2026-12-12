import { computed, onBeforeUnmount, ref, type Ref } from 'vue'
import type { Collection } from '@/database/types'
import { parentsOf, withSubCollections } from '@/utils/subCollections'
import type { CollectionRow, DropPosition } from '../filters'

// Drop a collection on the top or bottom edge of a row to place it before or
// after that row (same level), on the middle of a row to put it inside, or on
// the "Move to top level" zone (shown while dragging a sub-collection) to
// take it back out.
//
// While dragging, nothing reactive changes: dragover fires many times a
// second, and re-rendering the table on each one made dragging slow. The drop
// indicators are classes set straight on the element under the pointer.
// The only reactive change (showing the top-level zone) waits until after
// dragstart, since Chrome cancels a drag when the DOM changes during it.

/** The drop target id of the "Move to top level" zone. */
export const TOP_LEVEL = 'top-level'

export interface DraggedCollection {
  id: string
  parentId: string | null
  /** The collection and everything inside it: it can't be dropped into any of them. */
  inside: Set<string>
}

/** Whether the dragged collection can be dropped at `target`, given each collection's parent. */
export const canDrop = (
  drag: DraggedCollection | null,
  target: string,
  position: DropPosition,
  parents: Map<string, string>
): boolean => {
  if (!drag || drag.id === target) return false
  if (target === TOP_LEVEL) return drag.parentId !== null
  const parentId = position === 'inside' ? target : (parents.get(target) ?? null)
  if (position === 'inside' && parentId === drag.parentId) return false
  return parentId === null || !drag.inside.has(parentId)
}

// The edges of a row place before/after it; the middle puts inside. An
// expanded row's bottom edge also puts inside, since its sub-collections are
// what shows right below it.
const EDGE = 0.3

// The wheel doesn't scroll during a native drag, so holding the pointer near
// the top or bottom edge scrolls the list, faster the closer it gets.
const SCROLL_EDGE = 80
const MAX_SCROLL_SPEED = 18

// Lifting the finger at the end of a touch drag also lands as a click.
const CLICK_AFTER_DROP_MS = 400

const scrollerOf = (el: HTMLElement | null): HTMLElement => {
  for (let node = el?.parentElement; node; node = node.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(node).overflowY) && node.scrollHeight > node.clientHeight) return node
  }
  return document.scrollingElement as HTMLElement
}

export function useCollectionDrag(options: {
  allCollections: () => Collection[]
  rows: Ref<CollectionRow[]>
  collapsed: Ref<Set<string>>
  /** A collection dropped before/after/inside another one, or back to the top level (null). */
  onMove: (id: string, targetId: string | null, position: DropPosition) => void
}) {
  const { rows, collapsed, onMove } = options
  const parents = computed(() => parentsOf(options.allCollections()))

  let drag: DraggedCollection | null = null
  const showTopLevel = ref(false)

  const targetId = (target: string) => (target === TOP_LEVEL ? null : target)
  const accepts = (target: string, position: DropPosition) => canDrop(drag, target, position, parents.value)

  let dropEl: HTMLElement | null = null
  let dropPosition: DropPosition | null = null
  const showDrop = (el: HTMLElement | null, position: DropPosition | null) => {
    if (el === dropEl && position === dropPosition) return
    dropEl?.classList.remove(`drop-${dropPosition}`)
    el?.classList.add(`drop-${position}`)
    dropEl = el
    dropPosition = position
  }

  const positionAt = (clientY: number, rowEl: HTMLElement, row: CollectionRow): DropPosition => {
    const rect = rowEl.getBoundingClientRect()
    const y = (clientY - rect.top) / rect.height
    if (y < EDGE) return 'before'
    const expanded = row.childCount > 0 && !collapsed.value.has(row.id!)
    if (y > 1 - EDGE && !expanded) return 'after'
    return 'inside'
  }

  const positionIn = (event: DragEvent, row: CollectionRow): DropPosition =>
    positionAt(event.clientY, event.currentTarget as HTMLElement, row)

  // --- Auto-scroll -------------------------------------------------------------

  let scroller: HTMLElement | null = null
  let pointerY: number | null = null
  let scrollFrame = 0

  const trackPointer = (event: DragEvent) => {
    pointerY = event.clientY
  }

  const autoScroll = () => {
    if (scroller && pointerY !== null) {
      const isPage = scroller === document.scrollingElement
      const { top, bottom } = isPage ? { top: 0, bottom: window.innerHeight } : scroller.getBoundingClientRect()
      const intoTop = top + SCROLL_EDGE - pointerY
      const intoBottom = pointerY - (bottom - SCROLL_EDGE)
      const depth = intoTop > 0 ? -intoTop : intoBottom > 0 ? intoBottom : 0
      if (depth) {
        scroller.scrollTop += (Math.max(-SCROLL_EDGE, Math.min(SCROLL_EDGE, depth)) / SCROLL_EDGE) * MAX_SCROLL_SPEED
        // The rows move under a finger held still, so the landing spot does too.
        if (touchPoint) updateTouchDrop()
      }
    }
    scrollFrame = requestAnimationFrame(autoScroll)
  }

  const startAutoScroll = (el: HTMLElement) => {
    scroller = scrollerOf(el)
    document.addEventListener('dragover', trackPointer)
    scrollFrame = requestAnimationFrame(autoScroll)
  }

  const stopAutoScroll = () => {
    cancelAnimationFrame(scrollFrame)
    document.removeEventListener('dragover', trackPointer)
    scroller = null
    pointerY = null
  }

  // --- Mouse drag (the browser's drag and drop) --------------------------------

  let draggedEl: HTMLElement | null = null

  const beginDrag = (id: string, rowEl: HTMLElement) => {
    drag = {
      id,
      parentId: parents.value.get(id) ?? null,
      inside: withSubCollections([id], options.allCollections())
    }
    draggedEl = rowEl
    startAutoScroll(draggedEl)
    setTimeout(() => {
      if (!drag) return
      draggedEl?.classList.add('row--dragging')
      showTopLevel.value = drag.parentId !== null
    })
  }

  const onDragstart = (event: DragEvent, id: string) => {
    beginDrag(id, event.currentTarget as HTMLElement)
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move'
      event.dataTransfer.setData('text/plain', id)
    }
  }

  const onDragover = (event: DragEvent, target: string, position: DropPosition) => {
    if (!accepts(target, position)) {
      showDrop(null, null)
      return
    }
    event.preventDefault()
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'
    showDrop(event.currentTarget as HTMLElement, position)
  }

  // Moving over a cell inside the row also fires dragleave; only leaving the row counts.
  const onDragleave = (event: DragEvent) => {
    const el = event.currentTarget as HTMLElement
    if (dropEl === el && !el.contains(event.relatedTarget as Node | null)) showDrop(null, null)
  }

  const onDragend = () => {
    stopAutoScroll()
    showDrop(null, null)
    draggedEl?.classList.remove('row--dragging')
    draggedEl = null
    drag = null
    showTopLevel.value = false
  }

  const onDrop = (event: DragEvent, target: string, position: DropPosition) => {
    event.preventDefault()
    const id = drag?.id
    // The collection dropped into keeps its expanded/collapsed state.
    if (id && accepts(target, position)) onMove(id, targetId(target), position)
    onDragend()
  }

  // --- Touch drag --------------------------------------------------------------
  // The same moves from the row's grip, with pointer events: the browser's drag
  // and drop doesn't work with a finger. Same rules as above (accepts,
  // positionAt, the drop classes); the row under the finger is found by its
  // data-id. A plain element follows the finger, so nothing reactive changes
  // mid-drag here either.

  let touchPoint: { x: number; y: number } | null = null
  let touchDrop: { target: string; position: DropPosition } | null = null
  let ghost: HTMLElement | null = null
  let lastDropAt = 0

  const touchHit = (x: number, y: number) => {
    const el = document.elementFromPoint(x, y) as HTMLElement | null
    const zone = el?.closest<HTMLElement>('.top-level-drop')
    if (zone) return { el: zone, target: TOP_LEVEL, position: 'inside' as DropPosition }
    const rowEl = el?.closest<HTMLElement>('tr[data-id]')
    const row = rowEl && rows.value.find(r => r.id === rowEl.dataset.id)
    if (!rowEl || !row) return null
    return { el: rowEl, target: row.id!, position: positionAt(y, rowEl, row) }
  }

  const updateTouchDrop = () => {
    const hit = touchPoint && touchHit(touchPoint.x, touchPoint.y)
    if (hit && accepts(hit.target, hit.position)) {
      showDrop(hit.el, hit.position)
      touchDrop = { target: hit.target, position: hit.position }
    } else {
      showDrop(null, null)
      touchDrop = null
    }
  }

  const moveGhost = () => {
    if (ghost && touchPoint) ghost.style.transform = `translate(${touchPoint.x + 12}px, ${touchPoint.y - 36}px)`
  }

  const onTouchMove = (event: PointerEvent) => {
    touchPoint = { x: event.clientX, y: event.clientY }
    pointerY = event.clientY
    moveGhost()
    updateTouchDrop()
  }

  const endTouchDrag = () => {
    window.removeEventListener('pointermove', onTouchMove)
    window.removeEventListener('pointerup', onTouchUp)
    window.removeEventListener('pointercancel', endTouchDrag)
    ghost?.remove()
    ghost = null
    touchPoint = null
    touchDrop = null
    lastDropAt = Date.now()
    onDragend()
  }

  const onTouchUp = () => {
    const id = drag?.id
    const dropped = touchDrop
    endTouchDrag()
    if (id && dropped) onMove(id, targetId(dropped.target), dropped.position)
  }

  const onGripDown = (event: PointerEvent, row: CollectionRow) => {
    const rowEl = (event.currentTarget as HTMLElement).closest<HTMLElement>('tr')
    if (drag || !row.id || !rowEl) return
    // No scrolling, text selection or row click from the press itself.
    event.preventDefault()
    event.stopPropagation()
    beginDrag(row.id, rowEl)
    touchPoint = { x: event.clientX, y: event.clientY }
    pointerY = event.clientY
    ghost = Object.assign(document.createElement('div'), { className: 'collection-drag-ghost', textContent: row.label })
    document.body.append(ghost)
    moveGhost()
    window.addEventListener('pointermove', onTouchMove)
    window.addEventListener('pointerup', onTouchUp)
    window.addEventListener('pointercancel', endTouchDrag)
  }

  onBeforeUnmount(() => {
    if (touchPoint) endTouchDrag()
    else stopAutoScroll()
  })

  return {
    showTopLevel,
    /** A drag is under way (a long press that starts one also fires contextmenu). */
    isDragging: () => drag !== null,
    /** A touch drag just ended: the click it lands as mustn't open the collection. */
    justDropped: () => Date.now() - lastDropAt < CLICK_AFTER_DROP_MS,
    positionIn,
    onDragstart,
    onDragover,
    onDragleave,
    onDrop,
    onDragend,
    onGripDown
  }
}
