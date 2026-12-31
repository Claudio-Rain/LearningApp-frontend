import { expect, it, vi } from 'vitest'

vi.mock('@/database', () => ({
  getItemRefs: async () => ['a', 'b', 'hidden'].map(id => ({ id, collectionId: 'c' })),
  getAllCardProgress: async () => ['a', 'b'].map(id => ({ learning_item_id: id, strength_score: 1 })),
  getAllExcludedItems: async () => [{ id: 'e', learningItemId: 'hidden' }]
}))

import { useCollectionProgress } from '@/views/collectionList/composables/useCollectionProgress'
import { masteredShare } from '@/utils/collectionProgress'

it('reaches 100% when every card Study shows is mastered', async () => {
  const { tiersByCollection, loadProgress } = useCollectionProgress()
  await loadProgress()
  expect(masteredShare(tiersByCollection.value.get('c')!)).toBe(1)
})
