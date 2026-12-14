# Sync Architecture

The app works from IndexedDB on the device. A background sync keeps that copy
and the server (LearningApp-backend, PostgreSQL) in step. Nobody presses a
button: the collections page only shows how it's going (`SyncStatus.vue`).

## When it runs

`startSyncEngine()` (called once by `App.vue`) syncs:

- when the app opens and whenever it comes back on screen (`visibilitychange`),
  unless a sync ran in the last 30 s;
- every 2 minutes while it stays on screen;
- when the connection comes back (`online`);
- when a screen opens that wants fresh data (study, a collection), through `syncAll()`.

Local edits are pushed as they happen (`syncCardProgress()`, `syncLearningItems()`, …:
all of them are `pushPending()` now).

## One sync (`syncAll` → `runSync`)

```mermaid
flowchart TD
    A[syncAll] --> P[pullChanges]
    P -->|GET /api/sync/changes?since=cursor| S[(server)]
    P --> T[applySyncChanges: one IndexedDB transaction, rows + cursor]
    T --> E[announceSyncChanges → open screens reload]
    A --> U[pushPending]
    U -->|POST /api/sync/push, ~4 MB per request| S
    U --> M[markRowsSynced]
```

- **Pull**: one request for every table. With a cursor it returns only the rows
  changed since (stamped `UpdatedAt` by database triggers) and the ids deleted
  since (the `Deletions` table). It looks back 60 s further than the cursor so a
  write committing at that moment isn't missed. Without a cursor (a device's
  first sync, or "Download everything again") it returns everything.
- **Push**: every `pending` / `error` row, found through the `by_sync_status`
  index, sent in one transaction per request. A row edited again while it was
  on its way up stays pending.

Files: `sync/syncEngine.ts`, `sync/pullChanges.ts`, `sync/planChanges.ts`,
`sync/pushChanges.ts`, `sync/syncEvents.ts`, `local/syncChanges.ts`,
`remote/sync.ts`; backend `API/Controllers/SyncController.cs` and the
`SyncChangeTracking` migration.

## Conflict rules (`planTable`)

| Rule | |
|---|---|
| Local row `pending` / `error` | never overwritten or deleted by a pull |
| Remote row newer (or missing locally) | written, marked `synced` |
| Compared field | `lastModified`; progress `last_reviewed_at`; logs `created_at` |
| Deleted on the server | removed locally (unless pending) |
| Full sync | categories, collections, items and excluded items the server no longer has are removed; progress and logs are not pruned |

The content widget setting lives outside IndexedDB (chrome.storage /
localStorage) and follows the same lastModified-wins rule
(`applyRemoteContentWidget`).
