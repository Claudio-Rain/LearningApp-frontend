import { describe, expect, it } from 'vitest'
import type { AttemptLog } from '@/database/types'
import { progressSnapshot, selectionNames } from '@/views/studyProgress/progressSnapshot'

// Noon local time, so the local day never shifts with the time zone.
const at = (day: string) => new Date(`${day}T12:00:00`)
const log = (day: string): AttemptLog => ({
  learning_item_id: 'a',
  ease_score: 0.1,
  is_correct: true,
  created_at: at(day).toISOString()
})

const today = at('2026-12-15') // a Tuesday
const tiers = { new: 2, weak: 1, fair: 1, good: 3, mastered: 3 }

describe('selectionNames', () => {
  const all = [
    { id: 'p', title: 'Persian', categoryId: 'lang' },
    { id: 'v', title: 'Verbs', parentId: 'p' },
    { id: 'e', title: 'English', categoryId: 'lang' },
    { id: 'c', title: 'Calculus', categoryId: 'math' },
    { id: 'f', title: 'Physics', categoryId: 'math' }
  ]
  const categories = [{ id: 'lang', title: 'Languages' }, { id: 'math', title: 'Math' }]
  const pick = (...ids: string[]) => all.filter(c => ids.includes(c.id))

  it('names a fully chosen category instead of its collections', () => {
    expect(selectionNames(pick('p', 'v', 'e'), all, categories)).toEqual(['Languages'])
  })

  it('names single collections, not their sub-collections', () => {
    expect(selectionNames(pick('p', 'v', 'c'), all, categories)).toEqual(['Persian', 'Calculus'])
  })

  it('is empty when everything is chosen', () => {
    expect(selectionNames(all, all, categories)).toEqual([])
  })
})

describe('progressSnapshot', () => {
  it('names the selection and sums the last week', () => {
    const snap = progressSnapshot({
      selected: [{ id: 'p', title: 'Persian' }],
      collections: [{ id: 'p', title: 'Persian' }, { id: 'c', title: 'Calculus' }],
      categories: [],
      tiers,
      logs: [log('2026-12-15'), log('2026-12-09'), log('2026-12-08')],
      today
    })
    expect(snap.heading).toBe('Persian')
    expect(snap.lastWeek).toBe(2)
    expect(snap.revisions).toBe(3)
    expect(snap.date).toBe('Dec 15, 2026')
  })
})
