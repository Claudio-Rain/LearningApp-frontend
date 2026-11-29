import { describe, it, expect } from 'vitest'
import { SWIPE_MAX_MS, SWIPE_MIN_PX, swipeDirection } from '@/views/study/composables/useSwipeNav'

describe('swipeDirection', () => {
  it('turns a quick sideways swipe into a card change', () => {
    expect(swipeDirection(120, 10, 250)).toBe('prev') // finger moved right: back
    expect(swipeDirection(-120, -10, 250)).toBe('next') // finger moved left: forward
  })

  it('ignores short moves, slow drags and mostly vertical ones', () => {
    expect(swipeDirection(SWIPE_MIN_PX - 1, 0, 200)).toBeNull()
    expect(swipeDirection(150, 0, SWIPE_MAX_MS + 1)).toBeNull()
    expect(swipeDirection(90, 80, 200)).toBeNull() // diagonal while scrolling
    expect(swipeDirection(10, 300, 200)).toBeNull() // a scroll
  })
})
