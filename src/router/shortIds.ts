import { dbPromise, COLLECTIONS_STORE, LEARNING_ITEMS_STORE } from '@/database/local/db'

/*
 * Short codes for the address bar, YouTube style: /c/4fK9xQ/1zP3aB instead of
 * /#/collections/e27a3faf-4822-…/71e08ec6-0a54-…. A code is the id's first 8
 * hex digits in base 62 (6 characters); the app keeps using the full ids, and
 * a code is turned back into one with a key-range read of the local DB.
 * 32 bits per code: a clash needs two of one user's ids to share 8 hex digits.
 */

const ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const CODE = /^[0-9a-zA-Z]{6}$/

export const isUuid = (s: string) => UUID.test(s)

/** Codes seen or resolved so far, so views can read their id synchronously. */
const known = new Map<string, string>()

/** The code for an id; ids that aren't UUIDs (none expected) stay as they are. */
export function toCode(id: string): string {
  if (!isUuid(id)) return id
  let n = parseInt(id.slice(0, 8), 16)
  let code = ''
  for (let i = 0; i < 6; i++, n = Math.floor(n / 62)) code = ALPHABET[n % 62] + code
  known.set(code, id.toLowerCase())
  return code
}

/** The 8 hex digits a code stands for. */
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
  const prefix = codePrefix(param)
  const db = await dbPromise
  const name = store === 'collections' ? COLLECTIONS_STORE : LEARNING_ITEMS_STORE
  const [id] = await db.getAllKeys(name, IDBKeyRange.bound(prefix, prefix + '￿'), 1)
  if (typeof id === 'string') known.set(param, id)
}
