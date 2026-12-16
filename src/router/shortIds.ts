import { dbPromise, COLLECTIONS_STORE, LEARNING_ITEMS_STORE } from '@/database/local/db'

/*
 * Short codes for the address bar, YouTube style: /c/4fK9xQ/1zP3aB instead of
 * /#/collections/e27a3faf-4822-…/71e08ec6-0a54-…. A code is a 32-bit hash of
 * the whole id in base 62 (6 characters); the app keeps using the full ids,
 * and a code is turned back into one by hashing the ids in the local DB.
 *
 * It used to be the id's first 8 hex digits, which clashed for ids that share
 * their start: the Persian collections were made with 5a7e0001-0000-…-00XX
 * ids, so every one of them got the same code and a reload opened the wrong
 * deck. Hashing the whole id spreads them; old prefix codes still resolve.
 */

const ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const CODE = /^[0-9a-zA-Z]{6}$/

export const isUuid = (s: string) => UUID.test(s)

/** Codes seen or resolved so far, so views can read their id synchronously. */
const known = new Map<string, string>()

/** FNV-1a, 32 bits: small, fast, and spreads ids that differ only at the end. */
const hash = (s: string): number => {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0
  return h
}

const base62 = (n: number): string => {
  let code = ''
  for (let i = 0; i < 6; i++, n = Math.floor(n / 62)) code = ALPHABET[n % 62] + code
  return code
}

/** The code for an id; ids that aren't UUIDs (none expected) stay as they are. */
export function toCode(id: string): string {
  if (!isUuid(id)) return id
  const lower = id.toLowerCase()
  const code = base62(hash(lower))
  known.set(code, lower)
  return code
}

/** The 8 hex digits an old-style (prefix) code stands for. */
export function codePrefix(code: string): string {
  let n = 0
  for (const ch of code) n = n * 62 + ALPHABET.indexOf(ch)
  return n.toString(16).padStart(8, '0')
}

/** The full id behind a route param (a code already resolved, or a plain id). */
export const fromCode = (param: string): string => known.get(param) ?? param

/** Looks a code up in the local DB; afterwards fromCode() answers it. */
export async function resolveCode(param: string, store: 'collections' | 'items'): Promise<void> {
  if (!CODE.test(param) || known.has(param)) return
  const db = await dbPromise
  const name = store === 'collections' ? COLLECTIONS_STORE : LEARNING_ITEMS_STORE
  // Hash every id once (keys only, cheap); each later lookup is then instant.
  for (const key of await db.getAllKeys(name)) if (typeof key === 'string') toCode(key)
  if (known.has(param)) return
  // An old link, made when a code was the id's first 8 hex digits.
  const prefix = codePrefix(param)
  const [id] = await db.getAllKeys(name, IDBKeyRange.bound(prefix, prefix + '￿'), 1)
  if (typeof id === 'string') known.set(param, id)
}
