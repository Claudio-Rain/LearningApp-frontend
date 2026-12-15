import { openDB } from 'idb'

const DB_NAME = 'collections-db'
const COLLECTIONS_STORE = 'collections'
const LEARNING_ITEMS_STORE = 'learning_items'
const CARD_PROGRESS_STORE = 'card_progress'
const ATTEMPT_LOG_STORE = 'attempt_log'
const EXCLUDED_ITEMS_STORE = 'excluded_items'
const CATEGORIES_STORE = 'categories'
/** Small values about syncing itself (the /sync/changes cursor), by key. */
const SYNC_META_STORE = 'sync_meta'
/** Index on learning_items.collectionId. */
const BY_COLLECTION = 'by_collection'
/** Index on syncStatus, in every synced store: finds the rows to upload without reading the rest. */
const BY_SYNC_STATUS = 'by_sync_status'

/** Each store with the database version that introduced it (all keyed by id). */
const STORES: [version: number, name: string][] = [
  [1, COLLECTIONS_STORE],
  [2, LEARNING_ITEMS_STORE],
  [3, CARD_PROGRESS_STORE],
  [4, ATTEMPT_LOG_STORE],
  [5, EXCLUDED_ITEMS_STORE],
  [6, CATEGORIES_STORE],
]

export const dbPromise = openDB(DB_NAME, 9, {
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
    // Out-of-line keys: each value is stored under a name, not an id field.
    if (oldVersion < 8 && !db.objectStoreNames.contains(SYNC_META_STORE)) db.createObjectStore(SYNC_META_STORE)
    if (oldVersion < 9) {
      for (const [, name] of STORES) {
        const store = transaction.objectStore(name)
        if (!store.indexNames.contains(BY_SYNC_STATUS)) store.createIndex(BY_SYNC_STATUS, 'syncStatus')
      }
    }
  },
  // A tab (or the installed app's window) still on an older build keeps the
  // old version open, and the new version can't open until it closes: the
  // newer tab sat on an empty page with "Syncing…" for good. The old one lets
  // go and reloads into the new build.
  blocking(_current, _blocked, event) {
    (event.target as IDBDatabase).close()
    location.reload()
  },
  blocked() {
    console.warn('[db] waiting for another tab of the app to close the older database')
  }
})

export { BY_COLLECTION, BY_SYNC_STATUS, COLLECTIONS_STORE, LEARNING_ITEMS_STORE, CARD_PROGRESS_STORE, ATTEMPT_LOG_STORE, EXCLUDED_ITEMS_STORE, CATEGORIES_STORE, SYNC_META_STORE }
