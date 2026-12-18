import { describe, expect, it } from 'vitest'
import type { AttemptLog, CardProgress, LearningItem } from '@/database/types'
import {
  HOUR_LABELS,
  computeProgressStats,
  groupLogsByCard,
  newCardCount,
  recentLogs,
  replayCardStrength,
  strengthBuckets,
  weakestCollections,
  learningCurve,
  cardsOverTime,
  revisionsToMaster,
  hardestCards,
  cardsInTier,
  deadlinePlan,
  studyPace
} from '@/views/studyProgress/aggregation'

const log = (itemId: string, ease: number, day: number): AttemptLog => ({
  learning_item_id: itemId,
  ease_score: ease,
  is_correct: ease > 0,
  created_at: `2026-03-${String(day).padStart(2, '0')}T10:00:00Z`
})

const progress = (itemId: string, strength: number): CardProgress => ({
  learning_item_id: itemId,
  strength_score: strength,
  total_attempts: 1,
  weighted_attempts: 0,
  last_reviewed_at: '2026-03-01T10:00:00Z'
})

const item = (id: string): LearningItem => ({
  id,
  collectionId: 'c1',
  title: id,
  dateCreated: '2026-01-01T00:00:00Z',
  lastModified: '2026-01-01T00:00:00Z'
})

// Card a is listed out of order on purpose: replayed by date it starts at 0
// (the -0.15 is clamped) and masters on its 2nd attempt; replayed in array
// order it would master on the 1st. Card b never masters; card c masters at once.
const logs = [
  log('a', 0.8, 2),
  log('a', -0.15, 1),
  log('b', 0.1, 1),
  log('b', 0.1, 2),
  log('c', 1, 1)
]
const progressRows = [progress('a', 0.8), progress('b', 0.2), progress('c', 1)]
const items = ['a', 'b', 'c', 'd', 'e'].map(item)

describe('computeProgressStats', () => {
  it('replays each card by date to find attempts to master, and projects the rest', () => {
    expect(computeProgressStats({ logs, progress: progressRows, items })).toEqual({
      totalAttempts: 5,
      cardsLearned: 2,
      avgRevisionsToMaster: 1.5,
      totalCards: 5,
      // Only attempt 1 has the 3 cards a curve point needs: avg 0.367. Past it
      // the curve carries on at that slope, reaching 0.75 at attempt ~2.05:
      // b (at 0.2, attempt ~0.55) needs ~1.5, d and e (new) ~2.05 each.
      projectedAttemptsToFinish: 6
    })
  })

  it('reports no average to master when nothing has mastered yet', () => {
    const stats = computeProgressStats({ logs: [log('b', 0.1, 1)], progress: [], items: [item('b')] })
    expect(stats.avgRevisionsToMaster).toBe(0)
  })

  it('projects nothing without enough history for a curve', () => {
    expect(computeProgressStats({ logs: [], progress: [], items: [item('a')] }).projectedAttemptsToFinish).toBe(0)
    const oneCard = computeProgressStats({ logs: [log('b', 0.1, 1)], progress: [], items: [item('b')] })
    expect(oneCard.projectedAttemptsToFinish).toBe(0)
  })

  it('borrows the curve from all study when the selection has too little of its own', () => {
    // A barely studied collection (one revision) next to other study that does have a curve.
    const elsewhere = ['p', 'q', 'r'].flatMap(id => [1, 2, 3, 4].map(day => log(id, 0.2, day)))
    const fresh = { logs: [log('b', 0.1, 1)], progress: [], items: [item('b'), item('x')] }
    expect(computeProgressStats(fresh).projectedAttemptsToFinish).toBe(0)
    // 0.2 per revision elsewhere: about 3.75 for each of the two cards (7.5, rounded either way).
    const borrowed = computeProgressStats(fresh, elsewhere).projectedAttemptsToFinish
    expect(borrowed).toBeGreaterThanOrEqual(7)
    expect(borrowed).toBeLessThanOrEqual(8)
  })
})

describe('learning curve projection', () => {
  // Three cards, each gaining 0.2 per revision, four revisions each.
  const steady = ['p', 'q', 'r'].flatMap(id => [1, 2, 3, 4].map(day => log(id, 0.2, day)))

  it('averages strength after each revision number', () => {
    expect(learningCurve(steady).map(([x, s]) => [x, Math.round(s * 100) / 100])).toEqual([
      [1, 0.2],
      [2, 0.4],
      [3, 0.6],
      [4, 0.8],
    ])
  })

  it('reads the curve backwards from a card\'s strength to mastered (0.75)', () => {
    const curve = learningCurve(steady)
    // 0.75 sits three quarters of the way from attempt 3 to 4.
    expect(revisionsToMaster(0, curve)).toBeCloseTo(3.75)
    expect(revisionsToMaster(0.4, curve)).toBeCloseTo(1.75)
    expect(revisionsToMaster(0.9, curve)).toBe(0)
  })

  it('keeps mastered cards in later revisions, so the hard ones alone don\'t flatten the curve', () => {
    // Three cards master on their 2nd revision and stop; three hard ones crawl on at 0.1 a revision.
    const easy = ['e1', 'e2', 'e3'].flatMap(id => [1, 2].map(day => log(id, 0.4, day)))
    const hard = ['h1', 'h2', 'h3'].flatMap(id => [1, 2, 3, 4].map(day => log(id, 0.1, day)))
    const curve = learningCurve([...easy, ...hard])
    // Revision 4 averages the hard cards (0.4) with the mastered ones still at 0.8: 0.6, not 0.4.
    expect(curve.find(([x]) => x === 4)?.[1]).toBeCloseTo(0.6)
  })

  it('extends the curve along its last slope when it stops short of mastered', () => {
    const slow = ['p', 'q', 'r'].flatMap(id => [1, 2].map(day => log(id, 0.1, day)))
    // 0.1 per revision: 0.75 at attempt 7.5.
    expect(revisionsToMaster(0, learningCurve(slow))).toBeCloseTo(7.5)
  })
})

describe('strengthBuckets', () => {
  it('counts progress rows per scored tier', () => {
    expect(strengthBuckets(progressRows)).toEqual({ weak: 1, fair: 0, good: 0, mastered: 2 })
  })
})

describe('newCardCount', () => {
  it('counts items with neither a progress row nor an attempt log', () => {
    const data = { logs: [...logs, log('d', 0.1, 3)], progress: progressRows, items }
    expect(newCardCount(data)).toBe(1)
  })
})

describe('replayCardStrength', () => {
  it('reports clamped cumulative strength per attempt, in date order', () => {
    const steps: [string, number, number][] = []
    replayCardStrength(logs.filter(l => l.learning_item_id === 'a'), (id, n, s) => steps.push([id, n, s]))
    expect(steps).toEqual([['a', 1, 0], ['a', 2, 0.8]])
  })
})

describe('groupLogsByCard', () => {
  it('groups logs under their card id, keeping their order', () => {
    const grouped = groupLogsByCard(logs)
    expect([...grouped.keys()]).toEqual(['a', 'b', 'c'])
    expect(grouped.get('a')!.map(l => l.ease_score)).toEqual([0.8, -0.15])
  })
})

describe('recentLogs', () => {
  it('keeps logs at or after the cutoff', () => {
    const kept = recentLogs(logs, new Date('2026-03-02T10:00:00Z'))
    expect(kept).toEqual([logs[0], logs[3]])
  })
})

describe('studyPace', () => {
  const at = (minute: number, second = 0): AttemptLog => ({
    learning_item_id: 'x',
    ease_score: 3,
    is_correct: true,
    created_at: new Date(Date.UTC(2026, 2, 1, 10, minute, second)).toISOString()
  })

  it('counts only active time, skipping breaks over 5 minutes', () => {
    // 10 revisions a minute apart, a 1-hour break, then 2 more 30 s apart.
    const logs = [...Array.from({ length: 10 }, (_, i) => at(i)), at(70), at(70, 30)]
    // 10 gaps in 9.5 active minutes.
    expect(studyPace(logs)?.perHour).toBe(Math.round((10 / 9.5) * 60))
    // Only the first session is long enough to be a "best".
    expect(studyPace(logs)?.bestPerHour).toBe(60)
  })

  it('is undefined with no active time', () => {
    expect(studyPace([at(0)])).toBeUndefined()
    expect(studyPace([at(0), at(30)])).toBeUndefined()
  })
})

describe('HOUR_LABELS', () => {
  it('labels the 24 hours in 12-hour format', () => {
    expect(HOUR_LABELS).toHaveLength(24)
    expect([HOUR_LABELS[0], HOUR_LABELS[11], HOUR_LABELS[12], HOUR_LABELS[23]]).toEqual(['12am', '11am', '12pm', '11pm'])
  })
})


describe('what to study next', () => {
  const items: LearningItem[] = [
    { ...item('a'), collectionId: 'c1' },
    { ...item('b'), collectionId: 'c1' },
    { ...item('c'), collectionId: 'c2' },
    { ...item('d'), collectionId: 'c3' },
  ]
  const progressRows = [progress('a', 0.9), progress('b', 0.1), progress('c', 0.05), progress('d', 0.95)]

  it('ranks collections by how little is mastered, skipping fully mastered ones', () => {
    const cols = [{ id: 'c1', title: 'One' }, { id: 'c2', title: 'Two' }, { id: 'c3', title: 'Three' }, { id: 'c4', title: 'Empty' }]
    expect(weakestCollections(cols, items, progressRows).map(c => [c.id, c.mastered])).toEqual([
      ['c2', 0],
      ['c1', 0.5],
    ])
  })

  it('lists studied cards below good, weakest first', () => {
    expect(hardestCards(progressRows, items).map(c => c.id)).toEqual(['c', 'b'])
  })
  it('lists the cards of one tier, weakest first, so "Good 5" can show which five', () => {
    const rows = [progress('a', 0.6), progress('b', 0.74), progress('c', 0.5), progress('d', 0.95)]
    expect(cardsInTier(rows, items, 'good').map(c => [c.id, c.strength])).toEqual([['c', 0.5], ['a', 0.6], ['b', 0.74]])
    expect(cardsInTier(rows, items, 'mastered').map(c => c.id)).toEqual(['d'])
    expect(cardsInTier(rows, items, 'weak')).toEqual([])
  })
})

describe('cardsOverTime', () => {
  const card = (id: string, created: string): LearningItem => ({ ...item(id), dateCreated: `${created}T09:00:00` })
  const rev = (id: string, ease: number, at: string): AttemptLog => ({
    learning_item_id: id,
    ease_score: ease,
    is_correct: ease > 0,
    created_at: `${at}T12:00:00`
  })

  it('counts cards created each day and where studied ones stood', () => {
    const items = [card('a', '2026-03-01'), card('b', '2026-03-01'), card('c', '2026-03-03')]
    const logs = [rev('a', 0.1, '2026-03-02'), rev('a', 0.7, '2026-03-03'), rev('b', 0.3, '2026-03-03')]
    const days = cardsOverTime(items, logs, new Date('2026-03-04T10:00:00'))
    expect(days.map(d => [d.day, d.total, d.weak, d.fair, d.good, d.mastered])).toEqual([
      ['2026-03-01', 2, 0, 0, 0, 0],
      ['2026-03-02', 2, 1, 0, 0, 0],
      // a moves from weak to mastered (0.8); b lands in fair; c is created.
      ['2026-03-03', 3, 0, 1, 0, 1],
      ['2026-03-04', 3, 0, 1, 0, 1],
    ])
  })

  it('counts a card studied before its recorded creation from that study on', () => {
    const days = cardsOverTime([card('a', '2026-03-03')], [rev('a', 0.1, '2026-03-01')], new Date('2026-03-03T10:00:00'))
    expect(days.map(d => d.total)).toEqual([1, 1, 1])
  })

  it('is empty without cards or revisions', () => {
    expect(cardsOverTime([], [])).toEqual([])
  })
})

describe('deadlinePlan', () => {
  const today = new Date(2026, 2, 31, 12)

  it('splits the remaining revisions over the days left, today and the deadline included', () => {
    const plan = deadlinePlan(100, new Date(2026, 3, 9), [], today)
    expect(plan.daysLeft).toBe(10)
    expect(plan.perDay).toBe(10)
    expect(plan.pace).toBe(0)
    expect(plan.finishAtPace).toBeNull()
  })

  it('averages a young history over every day since the first revision, rest days included', () => {
    // 20 revisions, Mar 22 → Mar 31 is 10 days: 2 a day
    const logs = Array.from({ length: 20 }, (_, i) => log(`c${i}`, 0.1, i ? 28 : 22))
    const plan = deadlinePlan(20, new Date(2026, 3, 30), logs, today)
    expect(plan.studySince).toEqual(new Date(2026, 2, 22))
    expect(plan.pace).toBe(2)
    expect(plan.finishAtPace).toEqual(new Date(2026, 3, 9))
  })

  it('only looks at the last two weeks, so an old long break stops dragging the pace down', () => {
    // 5 revisions in early February, then a long break, then 28 in the last 14 days (Mar 18 → 31)
    const old = Array.from({ length: 5 }, (_, i) => ({ ...log(`o${i}`, 0.1, 1), created_at: new Date(2026, 1, 1, 12).toISOString() }))
    const recent = Array.from({ length: 28 }, (_, i) => log(`r${i}`, 0.1, 25))
    const plan = deadlinePlan(20, new Date(2026, 3, 30), [...old, ...recent], today)
    expect(plan.studySince).toEqual(new Date(2026, 1, 1))
    expect(plan.pace).toBe(2)
  })

  it('asks for everything at once when the deadline has passed', () => {
    const plan = deadlinePlan(50, new Date(2026, 2, 1), [], today)
    expect(plan.daysLeft).toBe(0)
    expect(plan.perDay).toBe(50)
  })
})
