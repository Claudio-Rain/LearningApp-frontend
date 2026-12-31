import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick, ref } from 'vue'

const store = vi.hoisted(() => ({ items: [] as unknown[], progress: [] as unknown[] }))
vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn() }) }))
vi.mock('@/shared/composables/useExcludedItems', () => ({ useExcludedItems: () => ({ excludedItemIds: { value: new Set() } }) }))
vi.mock('@/database', () => ({
  getCollections: async () => [{ id: 'c1', name: 'C' }],
  getLearningItemsIn: async () => store.items,
  getAllCardProgress: async () => store.progress,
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

const progress = (id: string, strength: number) => ({
  learning_item_id: id, strength_score: strength, total_attempts: 1, weighted_attempts: 0, last_reviewed_at: '2026-01-01T00:00:00Z'
})
const ids = (s: Awaited<ReturnType<typeof load>>) => s.studyQueue.value.map(i => i.id)

describe('focusing on some strength tiers', () => {
  let saved: string | null
  beforeEach(() => {
    saved = null
    vi.stubGlobal('localStorage', { getItem: () => saved, setItem: (_: string, v: string) => { saved = v } })
    // n is new; w1, w2 weak; f fair; m mastered.
    store.progress = [progress('w1', 0.1), progress('w2', 0.2), progress('f', 0.4), progress('m', 0.9)]
    return () => { store.progress = [] }
  })
  const deck = () => load('n', 'w1', 'w2', 'f', 'm')

  it('queues only those cards, and all of them again without a focus', async () => {
    const s = await deck()
    s.focusOn(['weak', 'fair'])
    expect(ids(s)).toEqual(['w1', 'w2', 'f'])
    expect(s.currentItem.value?.id).toBe('w1')
    s.goTo(2)
    s.isFlipped.value = true
    s.focusOn(null)
    expect(ids(s)).toEqual(['n', 'w1', 'w2', 'f', 'm'])
    expect(s.currentItem.value?.id).toBe('f')
    expect(s.isFlipped.value).toBe(true)
  })

  it('keeps a rated card until the round ends, then drops it if it left the tiers', async () => {
    const s = await deck()
    s.focusOn(['weak', 'fair'])
    s.recordAttempt(0.8)
    expect(ids(s)).toEqual(['w1', 'w2', 'f'])
    for (let i = 0; i < 3; i++) s.advance()
    expect(ids(s)).toEqual(['w2', 'f'])
    expect(s.currentIndex.value).toBe(0)
  })

  it('does not open a focused round with the card just seen', async () => {
    const s = await deck()
    s.focusOn(['weak', 'fair'])
    s.goTo(2)
    s.recordAttempt(-1)
    s.advance()
    expect(ids(s)).toEqual(['w1', 'f', 'w2'])
  })

  it('goes back to every card once the focused ones are learned', async () => {
    const s = await deck()
    s.focusOn(['fair'])
    s.isFlipped.value = true
    s.recordAttempt(1)
    expect(s.advance()).toBe(true)
    expect(s.focusedTiers.value).toBeNull()
    expect(s.studyQueue.value).toHaveLength(5)
    expect(s.isFlipped.value).toBe(false)
  })

  it('carries on with the rest when the last focused card is removed', async () => {
    const s = await deck()
    s.focusOn(['fair'])
    expect(s.removeItem('f')).toBe(false)
    expect(ids(s)).toEqual(['n', 'w1', 'w2', 'm'])
  })

  it('survives a restart and a reload', async () => {
    const s = await deck()
    s.focusOn(['weak'])
    s.goTo(1)
    await s.restart()
    expect(ids(s)).toEqual(['w1', 'w2'])
    s.goTo(1)
    await nextTick()
    const again = useStudySession(ref(['c1']))
    await again.loadData()
    expect(ids(again)).toEqual(['w1', 'w2'])
    expect(again.currentItem.value?.id).toBe('w2')
  })
})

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

  it('shows the new strength when going back to a card just rated', async () => {
    store.progress = [progress('a', 0.7), progress('b', 0.8)]
    const s = await load('a', 'b')
    store.progress = []
    expect(s.currentTier.value).toBe('good')
    s.recordAttempt(0.1)
    s.advance()
    s.prev()
    expect(s.currentItem.value?.id).toBe('a')
    expect(s.currentTier.value).toBe('mastered')
  })

  it('has nowhere to go with a single card', async () => {
    const s = await load('a')
    s.prev()
    expect(s.advance()).toBe(false)
    expect(s.currentIndex.value).toBe(0)
  })
})

describe('rating a new card', () => {
  it('counts a second rating given right after the first', async () => {
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} })
    const s = await load('n')
    s.recordAttempt(0.15)
    s.recordAttempt(0.15)
    expect(s.currentAttempts.value).toBe(2)
  })
})
