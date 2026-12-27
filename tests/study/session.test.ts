import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'

const store = vi.hoisted(() => ({ items: [] as unknown[] }))
vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn() }) }))
vi.mock('@/shared/composables/useExcludedItems', () => ({ useExcludedItems: () => ({ excludedItemIds: { value: new Set() } }) }))
vi.mock('@/database', () => ({
  getCollections: async () => [{ id: 'c1', name: 'C' }],
  getLearningItemsIn: async () => store.items,
  getAllCardProgress: async () => [],
  getAllAttemptLogs: async () => [],
  createAttemptLog: async () => 'log',
  createCardProgress: async () => 'progress',
  updateCardProgress: async () => {},
  syncCardProgress: async () => {},
  syncAttemptLogs: async () => {}
}))

import { useStudySession } from '@/views/study/composables/useStudySession'

const load = async (...ids: string[]) => {
  store.items = ids.map(id => ({ id, collectionId: 'c1', title: id, dateCreated: '', lastModified: '' }))
  const session = useStudySession(ref(['c1']))
  await session.loadData(false)
  return session
}

describe('going around the study queue', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} })
  })

  it('goes from the last card to the first and back', async () => {
    const s = await load('a', 'b', 'c')
    s.prev()
    expect(s.currentItem.value?.id).toBe('c')
    s.isFlipped.value = true
    expect(s.advance()).toBe(true)
    expect(s.currentItem.value?.id).toBe('a')
    expect(s.isFlipped.value).toBe(false)
    s.prev()
    expect(s.currentItem.value?.id).toBe('c')
  })

  it('starts the next round with the weakest card after rating them all', async () => {
    const s = await load('a', 'b', 'c')
    for (const ease of [0.9, 0.1, 0.5]) {
      s.recordAttempt(ease)
      s.advance()
    }
    expect(s.currentIndex.value).toBe(0)
    expect(s.studyQueue.value.map(i => i.id)).toEqual(['b', 'c', 'a'])
  })

  it('has nowhere to go with a single card', async () => {
    const s = await load('a')
    s.prev()
    expect(s.advance()).toBe(false)
    expect(s.currentIndex.value).toBe(0)
  })
})
