// Moving through a collection without the mouse:
//   ↓ / J and ↑ / K       next / previous item (in the order the list shows)
//   Alt+↓ / Alt+↑         next / previous collection (same category, skipping empty ones)
//   Esc                   back to the list (on a narrow screen showing one item)
// The swipe gestures in CollectionItemView call goItem / goCollection too.

import { computed, onMounted, onUnmounted, type Ref } from 'vue'
import type { Collection, LearningItem } from '@/database/types'
import { sortByPosition } from '@/utils/itemOrder'
import { isOverlayOpen, isTypingTarget, navAction, stepThrough } from '@/utils/keyboardNav'
import { readingSequence } from '@/views/collectionList/filters'

interface ItemTable {
  visibleIds: () => string[]
  revealSelected: () => void
}

interface Options {
  table: Ref<ItemTable | null>
  items: Ref<LearningItem[]>
  selected: Ref<LearningItem | null>
  collections: Ref<Collection[]>
  collectionId: string
  select: (item: LearningItem) => void
  openCollection: (id: string) => void
  /** Esc: leave the open item; false when there was nothing to leave. */
  back: () => boolean
}

export function useItemNavigation(o: Options) {
  const goItem = (step: 1 | -1) => {
    const ids = o.table.value?.visibleIds() ?? sortByPosition(o.items.value).map(i => i.id!)
    const id = stepThrough(ids, o.selected.value?.id, step)
    const item = id && o.items.value.find(i => i.id === id)
    if (!item) return
    o.select(item)
    o.table.value?.revealSelected()
  }

  const goCollection = (step: 1 | -1) => {
    const id = stepThrough(readingSequence(o.collections.value, o.collectionId), o.collectionId, step)
    if (id && id !== o.collectionId) o.openCollection(id)
  }

  /** "3 / 18" for the open item, in list order. */
  const position = computed(() => {
    const sorted = sortByPosition(o.items.value)
    const at = sorted.findIndex(i => i.id === o.selected.value?.id)
    return at < 0 ? null : { index: at + 1, total: sorted.length }
  })

  const onKeydown = (e: KeyboardEvent) => {
    if (isOverlayOpen() || isTypingTarget(e.target)) return
    if (e.key === 'Escape') {
      if (o.back()) e.preventDefault()
      return
    }
    const action = navAction(e)
    if (!action) return
    e.preventDefault()
    if (action === 'next') goItem(1)
    else if (action === 'prev') goItem(-1)
    else goCollection(action === 'nextGroup' ? 1 : -1)
  }

  onMounted(() => window.addEventListener('keydown', onKeydown))
  onUnmounted(() => window.removeEventListener('keydown', onKeydown))

  return { goItem, goCollection, position }
}
