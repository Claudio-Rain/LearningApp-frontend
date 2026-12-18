import {
  addDays,
  differenceInCalendarDays,
  eachDayOfInterval,
  format,
  parseISO,
  startOfDay
} from 'date-fns'
import type { AttemptLog, CardProgress, LearningItem } from '@/database/types'
import { masteredShare, tierCountsByCollection, totalOf } from '@/utils/collectionProgress'
import {
  SCORED_TIERS,
  STRENGTH_THRESHOLDS,
  clampStrength,
  isAtLeastTier,
  strengthTier,
  type ScoredTier,
  type StrengthTier
} from '@/utils/strength'
import type { ProgressChartData } from './charts/chartRegistry'

// Charts read the scale low→high and put never-studied cards last, rather than
// leading with them as STRENGTH_TIERS does for the distribution bar.
export const CHART_TIER_ORDER: StrengthTier[] = [...SCORED_TIERS, 'new']

// Hour-of-day labels: '12am', '1am', … '12pm', … '11pm'
export const HOUR_LABELS = Array.from({ length: 24 }, (_, h) => {
  if (h === 0) return '12am'
  if (h === 12) return '12pm'
  return h < 12 ? `${h}am` : `${h - 12}pm`
})

// Parsing an ISO timestamp costs far more than anything else done here, and the
// same few thousand log timestamps are read by every stat and chart on each
// render (many times over inside sort comparators). Each string is parsed once.
const timeCache = new Map<string, number>()
/** Milliseconds since the epoch for an ISO timestamp, parsed once per string. */
export const isoTime = (iso: string): number => {
  let t = timeCache.get(iso)
  if (t === undefined) {
    t = parseISO(iso).getTime()
    timeCache.set(iso, t)
  }
  return t
}

const dayCache = new Map<string, string>()
/** The local `yyyy-MM-dd` an ISO timestamp falls on, worked out once per string. */
export const localDay = (iso: string): string => {
  let d = dayCache.get(iso)
  if (d === undefined) {
    d = format(isoTime(iso), 'yyyy-MM-dd')
    dayCache.set(iso, d)
  }
  return d
}

// Chronological comparator for anything carrying a created_at ISO timestamp.
export const byCreatedAt = (a: { created_at: string }, b: { created_at: string }) =>
  isoTime(a.created_at) - isoTime(b.created_at)

// Group attempt logs by their card (learning item) id.
export function groupLogsByCard(logs: AttemptLog[]): Map<string, AttemptLog[]> {
  const map = new Map<string, AttemptLog[]>()
  for (const log of logs) {
    const list = map.get(log.learning_item_id)
    if (list) list.push(log)
    else map.set(log.learning_item_id, [log])
  }
  return map
}

// An empty count for every scored tier, ready to be incremented.
export const emptyTierCounts = (): Record<ScoredTier, number> =>
  Object.fromEntries(SCORED_TIERS.map(t => [t, 0])) as Record<ScoredTier, number>

export const tierCountsWithNew = (
  buckets: Record<ScoredTier, number>,
  newCards: number
): Record<StrengthTier, number> => ({ ...buckets, new: newCards })

export function strengthBuckets(progress: CardProgress[]): Record<ScoredTier, number> {
  const buckets = emptyTierCounts()
  // Every card here has a progress row, so no score lands in the 'new' tier.
  for (const p of progress) buckets[strengthTier(p.strength_score) as ScoredTier]++
  return buckets
}

// Cards never studied: no attempt log AND no card progress entry.
export function newCardCount({ logs, progress, items }: ProgressChartData): number {
  const studiedIds = new Set<string>()
  progress.forEach(p => studiedIds.add(p.learning_item_id))
  logs.forEach(l => studiedIds.add(l.learning_item_id))
  return items.filter(i => !studiedIds.has(i.id!)).length
}

export interface ProgressStats {
  totalAttempts: number
  cardsLearned: number
  avgRevisionsToMaster: number
  totalCards: number
  projectedAttemptsToFinish: number
}

/** `allLogs`: every attempt, to estimate revisions left when the selection has too little history. */
export function computeProgressStats(
  { logs, progress, items }: ProgressChartData,
  allLogs: readonly AttemptLog[] = []
): ProgressStats {
  // Avg revisions to master: for each card, simulate cumulative strength from
  // logs sorted by date and count how many attempts until it first masters.
  const masteredCounts: number[] = []
  for (const cardLogs of groupLogsByCard(logs).values()) {
    const sorted = cardLogs.slice().sort(byCreatedAt)
    let strength = 0
    for (let i = 0; i < sorted.length; i++) {
      strength = clampStrength(strength + sorted[i]!.ease_score)
      if (isAtLeastTier(strength, 'mastered')) {
        masteredCounts.push(i + 1)
        break
      }
    }
  }
  const avgRevisionsToMaster = masteredCounts.length > 0
    ? Math.round((masteredCounts.reduce((s, v) => s + v, 0) / masteredCounts.length) * 10) / 10
    : 0

  return {
    totalAttempts: logs.length,
    // "Learned" = out of the weak tiers, i.e. 'good' or better.
    cardsLearned: progress.filter(p => isAtLeastTier(p.strength_score, 'good')).length,
    avgRevisionsToMaster,
    totalCards: items.length,
    projectedAttemptsToFinish: estimateRevisionsToMaster({ logs, progress, items }, allLogs)
  }
}

// --- Learning curve and revisions left ------------------------------------------
//
// The learning curve is the average strength cards have after their 1st, 2nd,
// 3rd… revision — the blue line in "Strength vs revisions". The estimate of
// revisions left reads that same curve backwards: a card's current strength
// says how far along the curve it is, and the curve says how many more
// revisions it takes from there to reach mastered. A new card needs the whole
// climb; a card at 60% only the rest of it.

/** Attempt numbers with fewer cards than this are a noisy tail; left out. */
export const MIN_CURVE_SAMPLES = 3
/** Revisions a single card is ever projected to need, at most. */
const MAX_REVISIONS_PER_CARD = 100
/** Slope the extrapolation never drops below, so a flat tail can't project forever. */
const MIN_SLOPE = 0.005

export type CurvePoint = [attempt: number, strength: number]

/**
 * Average strength (0..1) after each revision number, from replaying every card.
 *
 * A card that reaches mastered mostly stops being reviewed, so left alone it
 * would drop out of every later revision number: from the 7th on, only the
 * cards that keep failing would be averaged, the curve would flatten around
 * 50% and a new card would look ~40 revisions from mastered. So a mastered
 * card keeps counting, at its final strength, through the later revision
 * numbers other cards reached.
 */
export function learningCurve(logs: AttemptLog[]): CurvePoint[] {
  const byAttempt = new Map<number, { sum: number; count: number }>()
  const add = (attempt: number, strength: number) => {
    const agg = byAttempt.get(attempt) ?? { sum: 0, count: 0 }
    agg.sum += strength
    agg.count++
    byAttempt.set(attempt, agg)
  }
  const last = new Map<string, CurvePoint>()
  replayCardStrength(logs, (itemId, attempt, strength) => {
    add(attempt, strength)
    last.set(itemId, [attempt, strength])
  })
  const maxAttempt = Math.max(0, ...[...last.values()].map(([attempt]) => attempt))
  for (const [attempt, strength] of last.values()) {
    if (!isAtLeastTier(strength, 'mastered')) continue
    for (let a = attempt + 1; a <= maxAttempt; a++) add(a, strength)
  }
  return [...byAttempt.entries()]
    .filter(([, agg]) => agg.count >= MIN_CURVE_SAMPLES)
    .sort((a, b) => a[0] - b[0])
    .map(([attempt, agg]) => [attempt, agg.sum / agg.count])
}

/**
 * Where on the curve a strength sits, as a (fractional) revision number: the
 * point it's interpolated between, or past the end, extended along the
 * curve's final slope. The curve starts at (0, 0), before any revision, and is
 * made non-decreasing so each strength has one place on it.
 */
function attemptAt(strength: number, curve: CurvePoint[]): number {
  const points: CurvePoint[] = [[0, 0]]
  for (const [attempt, s] of curve) points.push([attempt, Math.max(s, points[points.length - 1]![1])])
  for (let i = 1; i < points.length; i++) {
    const [x0, y0] = points[i - 1]!
    const [x1, y1] = points[i]!
    if (strength <= y1) return y1 === y0 ? x0 : x0 + ((strength - y0) / (y1 - y0)) * (x1 - x0)
  }
  // Past the end of the curve: carry on at its last few points' average slope.
  const tail = points.slice(-4)
  const [xa, ya] = tail[0]!
  const [xb, yb] = tail[tail.length - 1]!
  const slope = Math.max(MIN_SLOPE, xb > xa ? (yb - ya) / (xb - xa) : MIN_SLOPE)
  return xb + (strength - yb) / slope
}

/** Revisions left for one card at `strength` to reach mastered, following the curve. */
export function revisionsToMaster(strength: number, curve: CurvePoint[]): number {
  const mastered = STRENGTH_THRESHOLDS.good
  if (strength >= mastered) return 0
  const left = attemptAt(mastered, curve) - attemptAt(Math.max(0, strength), curve)
  return Math.min(MAX_REVISIONS_PER_CARD, Math.max(0, left))
}

/**
 * Revisions left until every card is mastered, following your learning curve
 * from each card's current strength (never-studied cards start at 0). 0 when
 * there isn't enough history for a curve yet.
 *
 * The curve comes from the cards shown when they have enough history of their
 * own (subjects differ: vocabulary sticks faster than calculus). A barely
 * studied selection borrows the curve from `fallbackLogs` (all your study),
 * since how you learn carries over better than "no estimate at all".
 */
export function estimateRevisionsToMaster(
  { logs, progress, items }: ProgressChartData,
  fallbackLogs: readonly AttemptLog[] = []
): number {
  let curve = learningCurve(logs)
  if (!curve.length && fallbackLogs.length > logs.length) curve = learningCurve([...fallbackLogs])
  if (!curve.length) return 0
  const strength = new Map(progress.map(p => [p.learning_item_id, p.strength_score]))
  const total = items.reduce((sum, item) => sum + revisionsToMaster(strength.get(item.id!) ?? 0, curve), 0)
  return Math.round(total)
}

// --- Deadline plan ----------------------------------------------------------------

export interface DeadlinePlan {
  /** Days from today through the deadline, both included; 0 once it has passed. */
  daysLeft: number
  /** Revisions a day needed to finish by the deadline (rounded up). */
  perDay: number
  /**
   * Revisions a day over the last PACE_WINDOW_DAYS (or since the first revision,
   * if that is more recent), rest days included.
   */
  pace: number
  /** Day of the first revision; null before any study. */
  studySince: Date | null
  /** When the work would be done at that pace; null before any study. */
  finishAtPace: Date | null
}

/**
 * How far back "your pace" looks. Averaging since the very first revision let an
 * old long break drag the pace down for good (user, 2026-12-16: "está contando
 * parones muy heavies"); two weeks still counts this week's rest days honestly.
 */
export const PACE_WINDOW_DAYS = 14

/**
 * What finishing `remaining` revisions by `deadline` asks of each day, next to
 * your recent average day and where that pace lands you.
 */
export function deadlinePlan(
  remaining: number,
  deadline: Date,
  logs: readonly AttemptLog[],
  today = new Date()
): DeadlinePlan {
  const daysLeft = Math.max(0, differenceInCalendarDays(deadline, today) + 1)
  const perDay = daysLeft ? Math.ceil(remaining / daysLeft) : remaining
  const first = logs.reduce<string | null>((min, l) => (!min || l.created_at < min ? l.created_at : min), null)
  const studySince = first ? startOfDay(parseISO(first)) : null
  const daysStudying = studySince ? differenceInCalendarDays(today, studySince) + 1 : 0
  const windowDays = Math.min(PACE_WINDOW_DAYS, daysStudying)
  const windowStart = addDays(startOfDay(today), 1 - windowDays)
  const recent = logs.filter(l => parseISO(l.created_at) >= windowStart).length
  const pace = windowDays ? recent / windowDays : 0
  const finishAtPace = pace > 0 ? addDays(startOfDay(today), Math.ceil(remaining / pace) - 1) : null
  return { daysLeft, perDay, pace, studySince, finishAtPace }
}

/** Per-card cumulative strength, replayed over that card's attempts in order. */
export function replayCardStrength(
  logs: AttemptLog[],
  onStep: (itemId: string, attemptNumber: number, strength: number) => void
): void {
  for (const [itemId, cardLogs] of groupLogsByCard(logs)) {
    const sorted = cardLogs.slice().sort(byCreatedAt)
    let strength = 0
    sorted.forEach((log, i) => {
      strength = clampStrength(strength + log.ease_score)
      onStep(itemId, i + 1, strength)
    })
  }
}

// --- Cards over time ------------------------------------------------------------

/** The collection on one day: how many cards existed, and how many sat in each level. */
export interface DaySnapshot {
  /** `yyyy-MM-dd`, local time */
  day: string
  /** Cards created by the end of the day (or already studied, if older than their record). */
  total: number
  weak: number
  fair: number
  good: number
  mastered: number
}


/**
 * One snapshot per day, from the first card or revision to `today`. Each
 * card's strength is replayed revision by revision, so a day's levels are
 * where every card stood at the end of it; cards never studied by then are
 * the gap between the levels and `total`.
 */
export function cardsOverTime(
  items: readonly LearningItem[],
  logs: readonly AttemptLog[],
  today = new Date()
): DaySnapshot[] {
  const created = items.map(i => localDay(i.dateCreated)).sort()
  const sortedLogs = [...logs].sort(byCreatedAt)
  const firstDay = [created[0], sortedLogs[0] && localDay(sortedLogs[0].created_at)].filter(Boolean).sort()[0]
  if (!firstDay) return []

  const levels = { weak: 0, fair: 0, good: 0, mastered: 0 } as Record<ScoredTier, number>
  const strength = new Map<string, number>()
  const createdOn = new Map(items.map(i => [i.id, localDay(i.dateCreated)]))
  // Cards studied before their own creation date (e.g. re-imported): they
  // count towards `total` from their first revision instead.
  const studiedEarly = new Set<string>()
  const notCreatedBy = (id: string, day: string) => (createdOn.get(id) ?? '￿') > day

  // Moves the card from the level it was in to the one this revision puts it in.
  const apply = (log: AttemptLog, day: string) => {
    const id = log.learning_item_id
    const before = strength.get(id)
    const after = clampStrength((before ?? 0) + log.ease_score)
    if (before === undefined && notCreatedBy(id, day)) studiedEarly.add(id)
    if (before !== undefined) levels[strengthTier(before) as ScoredTier]--
    levels[strengthTier(after) as ScoredTier]++
    strength.set(id, after)
  }

  const snapshots: DaySnapshot[] = []
  let nextCreated = 0
  let nextLog = 0
  for (const date of eachDayOfInterval({ start: parseISO(firstDay), end: today })) {
    const day = format(date, 'yyyy-MM-dd')
    while (nextCreated < created.length && created[nextCreated]! <= day) nextCreated++
    for (let log = sortedLogs[nextLog]; log && localDay(log.created_at) <= day; log = sortedLogs[++nextLog]) {
      apply(log, day)
    }
    // Once an early card's own creation day comes round, `created` counts it.
    const early = [...studiedEarly].filter(id => notCreatedBy(id, day)).length
    snapshots.push({ day, total: nextCreated + early, ...levels })
  }
  return snapshots
}

/** Attempt logs at or after `cutoff`. */
export function recentLogs(logs: AttemptLog[], cutoff: Date): AttemptLog[] {
  const from = cutoff.getTime()
  return logs.filter(log => isoTime(log.created_at) >= from)
}

/** A gap longer than this between two revisions is a break, not study time. */
const PACE_BREAK_MS = 5 * 60_000
/** Sessions shorter than this many revisions are too noisy to be a "best". */
const PACE_MIN_SESSION = 10

export interface StudyPace {
  /** Revisions per hour of active study, across all the logs given. */
  perHour: number
  /** The fastest session of at least PACE_MIN_SESSION revisions, if any. */
  bestPerHour?: number
}

/**
 * How fast revisions go while studying: only the time between revisions that
 * are at most 5 minutes apart counts, so breaks and other days don't dilute it.
 * Undefined when there is no active time to measure.
 */
export function studyPace(logs: readonly AttemptLog[]): StudyPace | undefined {
  const times = logs.map(log => isoTime(log.created_at)).sort((a, b) => a - b)
  let activeMs = 0
  let revisions = 0
  let bestPerHour: number | undefined
  let sessionMs = 0
  let sessionGaps = 0
  const closeSession = () => {
    if (sessionGaps + 1 >= PACE_MIN_SESSION && sessionMs > 0) {
      const pace = (sessionGaps / sessionMs) * 3_600_000
      bestPerHour = Math.max(bestPerHour ?? 0, pace)
    }
    sessionMs = 0
    sessionGaps = 0
  }
  for (let i = 1; i < times.length; i++) {
    const gap = times[i]! - times[i - 1]!
    if (gap > PACE_BREAK_MS) {
      closeSession()
      continue
    }
    activeMs += gap
    revisions++
    sessionMs += gap
    sessionGaps++
  }
  closeSession()
  if (activeMs <= 0) return undefined
  return {
    perHour: Math.round((revisions / activeMs) * 3_600_000),
    bestPerHour: bestPerHour === undefined ? undefined : Math.round(bestPerHour)
  }
}

// --- What to study next -------------------------------------------------------

export interface WeakCollection {
  id: string
  title: string
  items: number
  /** 0..1 share of items mastered. */
  mastered: number
}

/**
 * The collections with the lowest share of items mastered, weakest first.
 * Only collections holding items count (a parent's items live in its
 * sub-collections), and fully mastered ones are left out — nothing to do there.
 */
export function weakestCollections(
  collections: readonly { id?: string; title: string }[],
  items: readonly LearningItem[],
  progress: readonly CardProgress[],
  limit = 5
): WeakCollection[] {
  const strength = new Map(progress.map(p => [p.learning_item_id, p.strength_score]))
  const counts = tierCountsByCollection(items, strength)
  return collections
    .flatMap(c => {
      const tiers = c.id ? counts.get(c.id) : undefined
      const mastered = tiers ? masteredShare(tiers) : null
      if (!tiers || mastered === null || mastered >= 1) return []
      return [{ id: c.id!, title: c.title, items: totalOf(tiers), mastered }]
    })
    .sort((a, b) => a.mastered - b.mastered || b.items - a.items)
    .slice(0, limit)
}

export interface HardCard {
  id: string
  collectionId: string
  title: string
  /** 0..1 */
  strength: number
}

/**
 * The studied cards in one tier, weakest first — what the overview lists when
 * a tier in its legend is clicked ("which 5 are still only good?").
 */
export function cardsInTier(
  progress: readonly CardProgress[],
  items: readonly LearningItem[],
  tier: ScoredTier
): HardCard[] {
  const byId = new Map(items.map(i => [i.id, i]))
  return progress
    .filter(p => strengthTier(p.strength_score) === tier && byId.has(p.learning_item_id))
    .sort((a, b) => a.strength_score - b.strength_score)
    .map(p => {
      const item = byId.get(p.learning_item_id)!
      return { id: item.id!, collectionId: item.collectionId, title: item.title, strength: p.strength_score }
    })
}

/** Studied cards not yet learned (below 'good'), weakest first. */
export function hardestCards(progress: readonly CardProgress[], items: readonly LearningItem[], limit = 8): HardCard[] {
  const byId = new Map(items.map(i => [i.id, i]))
  return progress
    .filter(p => !isAtLeastTier(p.strength_score, 'good') && byId.has(p.learning_item_id))
    .sort((a, b) => a.strength_score - b.strength_score)
    .slice(0, limit)
    .map(p => {
      const item = byId.get(p.learning_item_id)!
      return { id: item.id!, collectionId: item.collectionId, title: item.title, strength: p.strength_score }
    })
}
