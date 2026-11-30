import { describe, it, expect } from 'vitest'
import { navAction, stepThrough } from '@/utils/keyboardNav'
import { readingSequence } from '@/views/collectionList/filters'
import type { Collection } from '@/database/types'

const key = (key: string, mods: Partial<Record<'altKey' | 'ctrlKey' | 'metaKey' | 'shiftKey', boolean>> = {}) =>
  ({ key, altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, ...mods })

describe('navAction', () => {
  it('maps arrows and J/K to next / previous, Alt to the next / previous group', () => {
    expect(navAction(key('ArrowDown'))).toBe('next')
    expect(navAction(key('j'))).toBe('next')
    expect(navAction(key('ArrowUp'))).toBe('prev')
    expect(navAction(key('K'))).toBe('prev')
    expect(navAction(key('ArrowDown', { altKey: true }))).toBe('nextGroup')
    expect(navAction(key('ArrowUp', { altKey: true }))).toBe('prevGroup')
  })

  it('leaves other keys and Ctrl/Cmd/Shift combinations to the browser', () => {
    expect(navAction(key('ArrowLeft'))).toBeNull()
    expect(navAction(key('ArrowDown', { ctrlKey: true }))).toBeNull()
    expect(navAction(key('ArrowDown', { shiftKey: true }))).toBeNull()
  })
})

describe('stepThrough', () => {
  const ids = ['a', 'b', 'c']
  it('steps and stops at both ends', () => {
    expect(stepThrough(ids, 'a', 1)).toBe('b')
    expect(stepThrough(ids, 'c', 1)).toBeNull()
    expect(stepThrough(ids, 'a', -1)).toBeNull()
  })
  it('starts at the first / last when nothing is selected', () => {
    expect(stepThrough(ids, undefined, 1)).toBe('a')
    expect(stepThrough(ids, undefined, -1)).toBe('c')
    expect(stepThrough([], 'a', 1)).toBeNull()
  })
})

describe('readingSequence', () => {
  const col = (id: string, extra: Partial<Collection> = {}): Collection =>
    ({ id, title: id, dateCreated: '', lastModified: '', numberOfItems: 1, ...extra }) as Collection
  const all = [
    col('chem-folder', { categoryId: 'chem', numberOfItems: 0, order: 0 }),
    col('stoich', { parentId: 'chem-folder', order: 0 }),
    col('empty', { parentId: 'chem-folder', order: 1, numberOfItems: 0 }),
    col('gases', { parentId: 'chem-folder', order: 2 }),
    col('dotnet', { categoryId: 'net', order: 1 }),
  ]

  it('stays in the same category, in tree order, skipping collections with no items', () => {
    expect(readingSequence(all, 'stoich')).toEqual(['stoich', 'gases'])
  })

  it('keeps the current collection even when it is empty', () => {
    expect(readingSequence(all, 'empty')).toEqual(['stoich', 'empty', 'gases'])
  })
})
