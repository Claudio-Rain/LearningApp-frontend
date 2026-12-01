import { openDB } from 'idb'

const DB_NAME = 'collections-db'
const COLLECTIONS_STORE = 'collections'
const LEARNING_ITEMS_STORE = 'learning_items'
const CARD_PROGRESS_STORE = 'card_progress'
const ATTEMPT_LOG_STORE = 'attempt_log'
const EXCLUDED_ITEMS_STORE = 'excluded_items'
const CATEGORIES_STORE = 'categories'
/** Index on learning_items.collectionId. */
const BY_COLLECTION = 'by_collection'

/** Each store with the database version that introduced it (all keyed by id). */
const STORES: [version: number, name: string][] = [
  [1, COLLECTIONS_STORE],
  [2, LEARNING_ITEMS_STORE],
  [3, CARD_PROGRESS_STORE],
  [4, ATTEMPT_LOG_STORE],
  [5, EXCLUDED_ITEMS_STORE],
  [6, CATEGORIES_STORE],
]

export const dbPromise = openDB(DB_NAME, 7, {
  upgrade(db, oldVersion, _newVersion, transaction) {
    for (const [version, name] of STORES) {
      if (oldVersion < version && !db.objectStoreNames.contains(name)) {
        db.createObjectStore(name, { keyPath: 'id' })
      }
    }
    // Opening a collection reads only its items, instead of every item (with
    // its whole content) in the database and then filtering.
    if (oldVersion < 7) {
      const items = transaction.objectStore(LEARNING_ITEMS_STORE)
      if (!items.indexNames.contains(BY_COLLECTION)) items.createIndex(BY_COLLECTION, 'collectionId')
    }
  }
})

export { BY_COLLECTION, COLLECTIONS_STORE, LEARNING_ITEMS_STORE, CARD_PROGRESS_STORE, ATTEMPT_LOG_STORE, EXCLUDED_ITEMS_STORE, CATEGORIES_STORE }
