import { describe, it, expect } from 'vitest'
import { firstImageSrc, isRtl, titleParts, wrapWords } from '@/utils/shareCover'
import { shareUrl } from '@/database/remote/shares'

describe('share cover', () => {
  it('finds the first image, however deep', () => {
    const doc = {
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'A' }] },
        { type: 'blockquote', content: [{ type: 'image', attrs: { src: 'data:image/svg+xml;base64,AAA' } }] },
        { type: 'image', attrs: { src: 'second.png' } },
      ],
    }
    expect(firstImageSrc(doc)).toBe('data:image/svg+xml;base64,AAA')
  })

  it('skips images without a src and cards without images', () => {
    expect(firstImageSrc({ type: 'doc', content: [{ type: 'image', attrs: { src: '' } }] })).toBeUndefined()
    expect(firstImageSrc({ type: 'doc', content: [{ type: 'paragraph' }] })).toBeUndefined()
    expect(firstImageSrc(undefined)).toBeUndefined()
  })
})

describe('cover text', () => {
  it('splits a bilingual title and drops $math$ delimiters', () => {
    expect(titleParts('جرم مولی چیست؟ / What is molar mass?')).toEqual(['جرم مولی چیست؟', 'What is molar mass?'])
    expect(titleParts('What is $e^x$?')).toEqual(['What is e^x?'])
    // A slash without spaces is part of the text (km/h), not a separator.
    expect(titleParts('Why km/h?')).toEqual(['Why km/h?'])
  })

  it('reads a line right to left when its first letter is Persian', () => {
    expect(isRtl('جرم مولی چیست؟')).toBe(true)
    expect(isRtl('2. جرم')).toBe(true)
    expect(isRtl('delam (دلم) = my heart')).toBe(false)
  })

  it('wraps words and ends a cut-off last line with …', () => {
    const measure = (s: string) => s.length
    expect(wrapWords(measure, 'aa bb cc dd', 5, 9)).toEqual(['aa bb', 'cc dd'])
    expect(wrapWords(measure, 'aa bb cc dd ee ff', 5, 2)).toEqual(['aa bb', 'cc…'])
    // A word longer than the line still gets its own line.
    expect(wrapWords(measure, 'abcdefgh ab', 5, 9)).toEqual(['abcdefgh', 'ab'])
  })
})

describe('share url', () => {
  it('is /s/<token> on the app origin, not under /api', () => {
    // No `location` under the tests' Node environment: the production origin.
    expect(shareUrl('abc_-12')).toBe('https://learningapp.alwaysdata.net/s/abc_-12')
  })
})
