import { describe, expect, it } from 'vitest'
import type { CardProgress, LearningItem } from '@/database/types'
import { buildStudyQueue, isNewProgress, mergeCollectionItems, nextRound, resumeOrder, summarizeProgress } from '@/views/study/queue'

const item = (id: string, title = id): LearningItem => ({
  id,
  collectionId: 'c1',
  title,
  dateCreated: '2026-01-01T00:00:00Z',
  lastModified: '2026-01-01T00:00:00Z'
})

const progress = (id: string, strength: number, attempts: number, reviewed?: string): CardProgress => ({
  learning_item_id: id,
  strength_score: strength,
  total_attempts: attempts,
  weighted_attempts: 0,
  last_reviewed_at: reviewed ?? '2026-01-01T00:00:00Z'
})

const mapOf = (...rows: CardProgress[]) => new Map(rows.map(p => [p.learning_item_id, p]))

describe('isNewProgress', () => {
  it('treats missing progress and zero attempts as new', () => {
    expect(isNewProgress(undefined)).toBe(true)
    expect(isNewProgress(progress('a', 0.5, 0))).toBe(true)
    expect(isNewProgress(progress('a', 0.5, 1))).toBe(false)
  })
})

describe('nextRound', () => {
  const queue = buildStudyQueue([item('a'), item('b'), item('c')], new Map())

  it('re-sorts by the new ratings and carries the new progress', () => {
    const round = nextRound(queue, mapOf(progress('a', 0.9, 1), progress('b', 0.1, 1), progress('c', 0.5, 1)), 'c')
    expect(round.map(i => i.id)).toEqual(['b', 'c', 'a'])
    expect(round[0]?.progress?.strength_score).toBe(0.1)
  })

  it('does not open with the card just seen', () => {
    const round = nextRound(queue, mapOf(progress('a', 0.9, 1), progress('b', 0.5, 1), progress('c', 0, 1)), 'c')
    expect(round.map(i => i.id)).toEqual(['b', 'c', 'a'])
  })

  it('copes with one card or none', () => {
    expect(nextRound([], new Map())).toEqual([])
    expect(nextRound(queue.slice(0, 1), new Map(), 'a').map(i => i.id)).toEqual(['a'])
  })
})

describe('buildStudyQueue', () => {
  it('puts new cards first, then weakest, then least recently reviewed, then by title', () => {
    const items = [item('strong'), item('weak'), item('new'), item('old'), item('b', 'B'), item('a', 'A')]
    const map = mapOf(
      progress('strong', 0.9, 3),
      progress('weak', 0.1, 3),
      progress('old', 0.5, 2, '2025-01-01T00:00:00Z'),
      progress('a', 0.5, 2, '2026-06-01T00:00:00Z'),
      progress('b', 0.5, 2, '2026-06-01T00:00:00Z')
    )
    expect(buildStudyQueue(items, map).map(i => i.id)).toEqual(['new', 'weak', 'old', 'a', 'b', 'strong'])
  })

  it('attaches each card its progress', () => {
    const [queued] = buildStudyQueue([item('x')], mapOf(progress('x', 0.3, 1)))
    expect(queued!.progress?.strength_score).toBe(0.3)
  })
})

describe('buildStudyQueue: untouched cards', () => {
  it('keeps the collection order instead of sorting titles alphabetically', () => {
    const at = (id: string, title: string, position: number) => ({ ...item(id, title), position })
    // Bilingual titles: "امتحانی" (Exam) sorts before "پایه" (Basic) alphabetically.
    const items = [at('exam', 'امتحانی: ...', 3), at('basic', 'پایه: ...', 2), at('concept', 'چرا ...', 1)]
    expect(buildStudyQueue(items, new Map()).map(i => i.id)).toEqual(['concept', 'basic', 'exam'])
  })
})

describe('mergeCollectionItems', () => {
  it('drops excluded items and duplicates across collections', () => {
    const merged = mergeCollectionItems([[item('a'), item('b')], [item('b'), item('c')]], new Set(['c']))
    expect(merged.map(i => i.id)).toEqual(['a', 'b'])
  })
})

describe('summarizeProgress', () => {
  it('counts new and revised cards, revisions and tiers', () => {
    const items = [item('n1'), item('n2'), item('w'), item('m')]
    const map = mapOf(progress('n2', 0.9, 0), progress('w', 0.1, 2), progress('m', 0.95, 5))
    expect(summarizeProgress(items, map)).toEqual({
      newCount: 2,
      revisedCount: 2,
      totalRevisions: 7,
      tierCounts: { new: 2, weak: 1, fair: 0, good: 0, mastered: 1 }
    })
  })
})

describe('resumeOrder', () => {
  const q = (...ids: string[]) => ids.map(id => ({ id }))

  it('restores the saved order and lands on the saved card', () => {
    const r = resumeOrder(q('a', 'b', 'c'), ['c', 'a', 'b'], 'a')
    expect(r?.queue.map(i => i.id)).toEqual(['c', 'a', 'b'])
    expect(r?.index).toBe(1)
  })

  it('skips cards that are gone and appends new ones in study order', () => {
    const r = resumeOrder(q('d', 'a', 'c'), ['c', 'b', 'a'], 'a')
    expect(r?.queue.map(i => i.id)).toEqual(['c', 'a', 'd'])
    expect(r?.index).toBe(1)
  })

  it('gives up when the saved current card no longer exists', () => {
    expect(resumeOrder(q('a', 'b'), ['a', 'x'], 'x')).toBeNull()
  })
})
