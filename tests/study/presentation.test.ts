import { describe, expect, it } from 'vitest'
import { phaseSeconds } from '@/views/study/composables/usePresentation'
import type { StudyItem } from '@/views/study/types'

const card = (title: string, answer: string) =>
  ({
    title,
    content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: answer }] }] }
  }) as unknown as StudyItem

describe('phaseSeconds', () => {
  it('gives a short question its minimum and a short answer its own', () => {
    expect(phaseSeconds(card('Cat?', 'gorbe'), 'question')).toBe(4)
    expect(phaseSeconds(card('Cat?', 'gorbe'), 'answer')).toBe(6)
  })

  it('grows with the words to read, up to a cap', () => {
    const long = Array.from({ length: 60 }, () => 'word').join(' ')
    expect(phaseSeconds(card('Q?', long), 'answer')).toBe(22)
    const huge = Array.from({ length: 1000 }, () => 'word').join(' ')
    expect(phaseSeconds(card(huge, huge), 'question')).toBe(15)
    expect(phaseSeconds(card(huge, huge), 'answer')).toBe(45)
  })
})
