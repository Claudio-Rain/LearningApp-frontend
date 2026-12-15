import { describe, expect, it } from 'vitest'
import { cardSeconds } from '@/views/study/composables/usePresentation'
import type { StudyItem } from '@/views/study/types'

const card = (title: string, answer: string) =>
  ({
    title,
    content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: answer }] }] }
  }) as unknown as StudyItem

describe('cardSeconds', () => {
  it('gives a short card its minimum, the same for both sides', () => {
    expect(cardSeconds(card('Cat?', 'gorbe'))).toBe(6)
  })

  it('takes the longer side, up to a cap', () => {
    const long = Array.from({ length: 60 }, () => 'word').join(' ')
    expect(cardSeconds(card('Q?', long))).toBe(22)
    const huge = Array.from({ length: 1000 }, () => 'word').join(' ')
    expect(cardSeconds(card(huge, 'x'))).toBe(15)
    expect(cardSeconds(card(huge, huge))).toBe(45)
  })

  it('follows the pace', () => {
    expect(cardSeconds(card('Cat?', 'gorbe'), 2)).toBe(3)
  })
})
