import { describe, expect, it } from 'vitest'
import { focusForSpan, tierSpan } from '@/views/study/tierFocus'

const counts = { new: 0, weak: 3, fair: 2, good: 0, mastered: 5 }

describe('dragging across the strength bar', () => {
  it('spans the tiers in between, in either direction', () => {
    expect(tierSpan('weak', 'good')).toEqual(['weak', 'fair', 'good'])
    expect(tierSpan('good', 'weak')).toEqual(['weak', 'fair', 'good'])
    expect(tierSpan('fair', 'fair')).toEqual(['fair'])
  })

  it('means every card when no card is left out, and nothing when it has none', () => {
    expect(focusForSpan(['weak', 'fair'], counts)).toEqual(['weak', 'fair'])
    expect(focusForSpan(['weak', 'fair', 'good', 'mastered'], counts)).toBeNull()
    expect(focusForSpan(['good'], counts)).toBeUndefined()
  })
})
