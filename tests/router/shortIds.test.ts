import { describe, expect, it, vi } from 'vitest'

vi.mock('@/database/local/db', () => ({ dbPromise: Promise.resolve({}), COLLECTIONS_STORE: 'c', LEARNING_ITEMS_STORE: 'i' }))
const { toCode, codePrefix, fromCode } = await import('@/router/shortIds')

describe('short ids', () => {
  it('turns a UUID into 6 characters that lead back to its first 8 hex digits', () => {
    const id = 'e27a3faf-4822-455b-bd1d-977af8321f68'
    const code = toCode(id)
    expect(code).toMatch(/^[0-9a-zA-Z]{6}$/)
    expect(codePrefix(code)).toBe('e27a3faf')
    expect(fromCode(code)).toBe(id)
  })

  it('pads small prefixes and keeps them reversible', () => {
    const code = toCode('0000002a-0000-4000-8000-000000000000')
    expect(code).toHaveLength(6)
    expect(codePrefix(code)).toBe('0000002a')
  })

  it('leaves anything that is not a UUID alone', () => {
    expect(toCode('abc')).toBe('abc')
    expect(fromCode('not-a-code')).toBe('not-a-code')
  })
})
