import { describe, expect, it } from 'vitest'
import { latestProgressPerCard } from '@/utils/latestProgress'

const row = (id: string, card: string, strength: number, at: string) => ({
  id, learning_item_id: card, strength_score: strength, last_reviewed_at: at, total_attempts: 1, weighted_attempts: 0
})

describe('latestProgressPerCard', () => {
  it('keeps the row reviewed last, whatever the order', () => {
    const old = row('a', 'physics', 0, '2026-12-29T20:16:04-03:00')
    const recent = row('b', 'physics', 0.75, '2026-12-29T21:09:56-03:00')
    expect(latestProgressPerCard([old, recent])).toEqual([recent])
    expect(latestProgressPerCard([recent, old])).toEqual([recent])
  })

  it('compares times across UTC offsets', () => {
    const earlier = row('a', 'x', 0, '2026-12-29T21:00:00-03:00')
    const later = row('b', 'x', 1, '2026-12-29T20:30:00-04:00')
    expect(latestProgressPerCard([earlier, later])).toEqual([later])
  })
})
