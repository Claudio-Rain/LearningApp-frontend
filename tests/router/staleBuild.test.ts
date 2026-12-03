import { afterEach, describe, expect, it, vi } from 'vitest'
import { isChunkLoadError, reloadOnce } from '@/router/staleBuild'

const memoryStorage = (): Storage => {
  const data = new Map<string, string>()
  return {
    getItem: k => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: k => void data.delete(k),
    clear: () => data.clear(),
    key: i => [...data.keys()][i] ?? null,
    get length() { return data.size }
  }
}

describe('stale build recovery', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('recognises the chunk errors of Chrome, Firefox and Safari, and nothing else', () => {
    expect(isChunkLoadError(new TypeError('Failed to fetch dynamically imported module: https://x/assets/StudyProgressView-abc.js'))).toBe(true)
    expect(isChunkLoadError(new TypeError('error loading dynamically imported module'))).toBe(true)
    expect(isChunkLoadError(new TypeError('Importing a module script failed.'))).toBe(true)
    expect(isChunkLoadError(new Error('Cannot read properties of undefined'))).toBe(false)
  })

  it('reloads into the page asked for, but not again within seconds', () => {
    const assign = vi.fn()
    vi.stubGlobal('window', { location: { assign } })
    const storage = memoryStorage()

    expect(reloadOnce('/progress', storage, 1_000)).toBe(true)
    expect(assign).toHaveBeenCalledWith('/progress')
    expect(reloadOnce('/progress', storage, 5_000)).toBe(false)
    expect(assign).toHaveBeenCalledTimes(1)
    // A later deploy, long after, recovers again.
    expect(reloadOnce('/progress', storage, 60_000)).toBe(true)
  })
})
