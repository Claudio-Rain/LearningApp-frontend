import { describe, expect, it } from 'vitest'
import { canDrop, TOP_LEVEL, type DraggedCollection } from '@/views/collectionList/composables/useCollectionDrag'

// Tree: a > b > c, plus a top-level d.
const parents = new Map([
  ['b', 'a'],
  ['c', 'b']
])
const dragging = (id: string, parentId: string | null, inside: string[]): DraggedCollection => ({
  id,
  parentId,
  inside: new Set([id, ...inside])
})

describe('canDrop', () => {
  it('refuses when nothing is dragged or it is dropped on itself', () => {
    expect(canDrop(null, 'a', 'inside', parents)).toBe(false)
    expect(canDrop(dragging('d', null, []), 'd', 'before', parents)).toBe(false)
  })

  it('takes a sub-collection to the top level, but not a top-level one', () => {
    expect(canDrop(dragging('c', 'b', []), TOP_LEVEL, 'inside', parents)).toBe(true)
    expect(canDrop(dragging('d', null, []), TOP_LEVEL, 'inside', parents)).toBe(false)
  })

  it('refuses dropping inside the parent it already has', () => {
    expect(canDrop(dragging('c', 'b', []), 'b', 'inside', parents)).toBe(false)
    expect(canDrop(dragging('c', 'b', []), 'a', 'inside', parents)).toBe(true)
  })

  it('refuses dropping into its own sub-collections', () => {
    const a = dragging('a', null, ['b', 'c'])
    expect(canDrop(a, 'b', 'inside', parents)).toBe(false)
    expect(canDrop(a, 'c', 'before', parents)).toBe(false)
    expect(canDrop(a, 'd', 'inside', parents)).toBe(true)
  })

  it('places before or after a top-level row', () => {
    expect(canDrop(dragging('c', 'b', []), 'd', 'after', parents)).toBe(true)
  })
})
