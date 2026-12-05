import { describe, expect, it, vi } from 'vitest'

// The study selection it imports reads localStorage as soon as it loads.
vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} })
// The local DB, without IndexedDB: progress for three cards, one since deleted.
vi.mock('@/database', () => ({
  getAllCardProgress: async () => [
    { learning_item_id: 'old', last_reviewed_at: '2026-12-01T10:00:00-03:00' },
    { learning_item_id: 'gone', last_reviewed_at: '2026-12-04T10:00:00-03:00' },
    { learning_item_id: 'recent', last_reviewed_at: '2026-12-03T10:00:00-03:00' }
  ],
  getLearningItem: async (id: string) =>
    ({ old: { collectionId: 'physics' }, recent: { collectionId: 'numbers-1to5' } } as Record<string, object>)[id],
  getAllLearningItems: async () => [],
  getCollections: async () => [
    { id: 'numbers', parentId: null }, { id: 'numbers-1to5', parentId: 'numbers' }, { id: 'physics' }
  ]
}))
vi.mock('@/router/shortIds', () => ({ toCode: (id: string) => id }))
const { isBusy, lastStudiedCollection } = await import('@/shared/composables/useIdlePresentation')

describe('idle presentation: what to present', () => {
  it('picks the whole top-level deck of the card reviewed last, skipping deleted cards', async () => {
    expect(await lastStudiedCollection()).toBe('numbers')
  })
})

// Just enough of a Document for isBusy.
const fakeDoc = ({
  matches = [] as string[],
  focused = { tagName: 'BODY', isContentEditable: false },
  textareas = [] as string[]
} = {}) => ({
  querySelector: (sel: string) => (matches.includes(sel) ? {} : null),
  querySelectorAll: () => textareas.map(value => ({ value })),
  activeElement: focused
}) as unknown as Document

describe('idle presentation: when not to leave the page', () => {
  it('is free on a quiet page', () => {
    expect(isBusy(fakeDoc())).toBe(false)
  })

  it('waits while a dialog is open or the cursor is in an editor', () => {
    expect(isBusy(fakeDoc({ matches: ['.v-overlay--active'] }))).toBe(true)
    expect(isBusy(fakeDoc({ focused: { tagName: 'DIV', isContentEditable: true } }))).toBe(true)
  })

  it('doesn\'t wait just because an editor is on screen (the collection page on a computer)', () => {
    expect(isBusy(fakeDoc({ matches: ['[contenteditable="true"]'] }))).toBe(false)
  })

  it('doesn\'t wait just because a field kept the cursor (the collection picker after choosing)', () => {
    expect(isBusy(fakeDoc({ focused: { tagName: 'INPUT', isContentEditable: false } }))).toBe(false)
  })

  it('waits while a text box holds unsaved text, but not an empty one', () => {
    expect(isBusy(fakeDoc({ textareas: ['  '] }))).toBe(false)
    expect(isBusy(fakeDoc({ textareas: ['What is a closure?'] }))).toBe(true)
  })
})
