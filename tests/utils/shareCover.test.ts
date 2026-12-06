import { describe, it, expect } from 'vitest'
import { firstImageSrc } from '@/utils/shareCover'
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

describe('share url', () => {
  it('is /s/<token> on the app origin, not under /api', () => {
    // No `location` under the tests' Node environment: the production origin.
    expect(shareUrl('abc_-12')).toBe('https://learningapp.alwaysdata.net/s/abc_-12')
  })
})
