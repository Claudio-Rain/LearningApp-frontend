import { describe, it, expect } from 'vitest'
import { markdownToTiptap } from '@/utils/markdown'
import { renderMath } from '@/utils/mathText'

describe('markdownToTiptap — images', () => {
  it('turns a paragraph holding only an image into an image node', () => {
    const doc = markdownToTiptap('Before\n\n![two sandwiches](data:image/svg+xml,%3Csvg%3E%3C/svg%3E)\n\nAfter')
    expect(doc.content!.map(n => n.type)).toEqual(['paragraph', 'image', 'paragraph'])
    expect(doc.content![1]!.attrs).toMatchObject({ src: 'data:image/svg+xml,%3Csvg%3E%3C/svg%3E', alt: 'two sandwiches' })
  })

  it('keeps an image inside running text as text, as before', () => {
    const doc = markdownToTiptap('See ![icon](x.svg) here')
    expect(doc.content!.map(n => n.type)).toEqual(['paragraph'])
  })
})

describe('chemistry formulas (mhchem)', () => {
  it('renders \\ce{} instead of an error', () => {
    const html = renderMath('\\ce{2H2 + O2 -> 2H2O}')
    expect(html).not.toContain('katex-error')
    expect(html).toContain('katex')
  })
})
