import { describe, it, expect, vi } from 'vitest'

// pushChanges.ts imports the database layer, which opens IndexedDB on load.
vi.mock('@/database/local', () => ({}))
vi.mock('@/database/remote', () => ({}))

const { chunkUnsent } = await import('@/database/sync/pushChanges')

const row = (id: string, pad = 0) => ({ id, syncStatus: 'pending' as const, text: 'x'.repeat(pad) })

describe('chunkUnsent', () => {
  it('keeps a small backlog in one request', () => {
    const chunks = chunkUnsent({ categories: [row('a')], cardProgress: [row('b'), row('c')] })
    expect(chunks).toHaveLength(1)
    expect(chunks[0]).toEqual({ categories: [row('a')], cardProgress: [row('b'), row('c')] })
  })

  it('splits by size, keeping order, and sends an oversized row alone', () => {
    const chunks = chunkUnsent({ learningItems: [row('1', 60), row('2', 60), row('3', 300), row('4', 10)] }, 250)
    expect(chunks.map(c => c.learningItems!.map(r => r.id))).toEqual([['1', '2'], ['3'], ['4']])
  })

  it('returns nothing when nothing is pending', () => {
    expect(chunkUnsent({})).toEqual([])
  })
})
