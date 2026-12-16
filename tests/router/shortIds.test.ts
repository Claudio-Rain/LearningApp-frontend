import { describe, expect, it, vi } from 'vitest'

// A tiny stand-in for the local DB: getAllKeys over a sorted key list, with an
// optional key range and count (enough for resolveCode).
const keys: Record<string, string[]> = {
  c: [
    '5a7e0001-0000-4000-8000-000000000001',
    '5a7e0001-0000-4000-8000-000000000002',
    'e27a3faf-4822-455b-bd1d-977af8321f68'
  ],
  i: []
}
const db = {
  getAllKeys: async (store: string, range?: IDBKeyRange, count?: number) => {
    const all = [...keys[store]!].sort().filter(k => !range || range.includes(k))
    return count ? all.slice(0, count) : all
  }
}
vi.stubGlobal('IDBKeyRange', {
  bound: (lo: string, hi: string) => ({ includes: (k: string) => k >= lo && k <= hi })
})
vi.mock('@/database/local/db', () => ({ dbPromise: Promise.resolve(db), COLLECTIONS_STORE: 'c', LEARNING_ITEMS_STORE: 'i' }))
const { toCode, codePrefix, fromCode, resolveCode } = await import('@/router/shortIds')

describe('short ids', () => {
  it('turns a UUID into 6 characters that lead back to it', () => {
    const id = 'e27a3faf-4822-455b-bd1d-977af8321f68'
    const code = toCode(id)
    expect(code).toMatch(/^[0-9a-zA-Z]{6}$/)
    expect(fromCode(code)).toBe(id)
  })

  it('gives ids that share their first 8 hex digits different codes', () => {
    const a = toCode('5a7e0001-0000-4000-8000-000000000001')
    const b = toCode('5a7e0001-0000-4000-8000-000000000002')
    expect(a).not.toBe(b)
  })

  it('leaves anything that is not a UUID alone', () => {
    expect(toCode('abc')).toBe('abc')
    expect(fromCode('not-a-code')).toBe('not-a-code')
  })
})

describe('resolveCode', () => {
  it('finds the right id on a fresh load, even among ids with the same start', async () => {
    const { toCode: freshToCode, fromCode: freshFromCode, resolveCode: freshResolve } = await freshModule()
    const id = '5a7e0001-0000-4000-8000-000000000002'
    const code = codeOf(id)
    expect(freshFromCode(code)).toBe(code) // nothing known yet, as after a reload
    await freshResolve(code, 'collections')
    expect(freshFromCode(code)).toBe(id)
    expect(freshToCode(id)).toBe(code)
  })

  it('still opens an old link whose code was the first 8 hex digits', async () => {
    const { fromCode: freshFromCode, resolveCode: freshResolve } = await freshModule()
    const old = oldCode('e27a3faf')
    await freshResolve(old, 'collections')
    expect(freshFromCode(old)).toBe('e27a3faf-4822-455b-bd1d-977af8321f68')
    expect(codePrefix(old)).toBe('e27a3faf')
  })

  it('ignores params that are not codes', async () => {
    await resolveCode('not-a-code', 'collections')
    expect(fromCode('not-a-code')).toBe('not-a-code')
  })
})

/** The module with an empty code cache, as after a page reload. */
async function freshModule() {
  vi.resetModules()
  return import('@/router/shortIds')
}

/** The code an id gets (computed on a throwaway module so no cache is shared). */
function codeOf(id: string): string {
  return toCode(id)
}

/** The old scheme: the id's first 8 hex digits in base 62. */
function oldCode(prefix: string): string {
  const ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'
  let n = parseInt(prefix, 16)
  let code = ''
  for (let i = 0; i < 6; i++, n = Math.floor(n / 62)) code = ALPHABET[n % 62] + code
  return code
}
