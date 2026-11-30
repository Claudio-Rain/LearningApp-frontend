import { describe, it, expect } from 'vitest'
import { itemCountFixes } from '../../src/database/sync/itemCounts'

describe('itemCountFixes', () => {
  const items = [{ collectionId: 'a' }, { collectionId: 'a' }, { collectionId: 'b' }]

  it('corrects counters that disagree with the real items, including empty collections', () => {
    const cols = [
      { id: 'a', numberOfItems: 2, syncStatus: 'synced' },   // right
      { id: 'b', numberOfItems: 5, syncStatus: 'synced' },   // too high
      { id: 'c', numberOfItems: 1, syncStatus: 'pending' },  // no items at all
    ]
    expect(itemCountFixes(cols, items)).toEqual([
      { id: 'b', numberOfItems: 1, syncStatus: 'synced' },
      { id: 'c', numberOfItems: 0, syncStatus: 'pending' },
    ])
  })

  it('returns nothing when every counter is right', () => {
    expect(itemCountFixes([{ id: 'a', numberOfItems: 2 }, { id: 'b', numberOfItems: 1 }], items)).toEqual([])
  })
})
