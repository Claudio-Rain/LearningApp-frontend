# After the migration: speed and polish

Ideas to pick up once the app runs on the API instead of Firestore (Phase B
of `LearningApp-backend/docs/archive/MIGRATION_PLAN.md`). None is urgent today: the app
works, and there is a single user. They are here so the reasons and the
numbers aren't lost.

## Where the time goes today (measured 2026-11-29)

Lighthouse, simulated mid-range phone on slow 4G, empty browser (a first
visit), `https://learningapp.alwaysdata.net` with compression on:

| | Value |
|---|---|
| Performance score | 45 / 100 (90+ is good, under 50 is poor) |
| First paint | 4.1 s |
| Usable (TTI) | ~15 s, simulated, an estimate |
| Downloaded | ~5.5 MB, of which **4.95 MB is the Firestore sync** |
| Main thread busy | ~16 s scripting, most of it handling the synced documents |

App code is ~400 KB compressed on first load; the sync, not the bundle, is
the bottleneck. Not measured yet: a daily open with the library already in
IndexedDB, and a manual Pull, timed on a throttled connection.

## 1. Pull only what changed (incremental sync)

**Today**: every open of the collection list (`CollectionListView` →
`syncAll()`), including coming back from a collection, downloads every
document of every collection (~8,700, ~5 MB) and compares each against
IndexedDB. A deletion is detected by a document no longer appearing
(`src/database/docs/sync-deletion-cases.md`), which is why everything has to
be fetched. On Firestore each full pull also costs ~8,700 of the 50,000 free
daily reads. That limit goes away with the migration.

**Plan**: build it into the API, not the client.
- Every row gets an `updatedAt` set by the server on each write (EF Core
  `SaveChanges` interceptor or a DB trigger), in one place, so no write
  path can forget it and an old client can't skip it. On Firestore this
  would have to be repeated at 58 call sites in `remote/`.
- Deletions leave a tombstone (table of entity, id, deletedAt), also written
  server-side.
- `GET /api/changes?since=<cursor>` returns changed rows plus tombstones;
  the cursor is the server's clock, never the device's. Query with a small
  overlap: merges are idempotent through `lastModified`.
- The client stores the cursor per device, applies only upserts and
  tombstones (same rules as today: never overwrite or delete `pending` /
  `error` items), and stops treating "missing" as "deleted".
- Safety net: the Pull button and a weekly automatic run still do a full
  sync.

Expected: a normal open downloads a few KB, and the main thread stays free.

## 2. Usable while it downloads

Someone new (e.g. given one collection) depends fully on their connection
for the first sync. Show and allow studying what has arrived so far (e.g.
10% of a collection) instead of waiting for all of it: write to IndexedDB in
pages and refresh the views as pages land. The app already shows local data
before the sync finishes (`Show the first study card without waiting for
Firebase`). This extends that to a first download.

## 3. Lighter first load (frontend)

Measure with the same Lighthouse run before and after each step:
- Load Mermaid, function-plot, charts and the Tiptap editor only when a
  view needs them (`LearningItemPanel` is 1.5 MB raw; `plotSpec` was 5.8 s of
  CPU, most of it probably the Firestore SDK bundled into that chunk).
- Replace the Material Design Icons webfont (394 KB, every icon) with
  `@mdi/js` SVG icons, which ship only the icons used.
- Move whatever heavy work is left (merging, statistics) off the main
  thread, e.g. into a Web Worker.

Target: 80–90+ on the mobile run once 1 and 3 are done.

## Not a problem (for the record)

- The server is in Paris (~225 ms from Chile) and the free plan answers in
  ~490 ms. Since compression (2026-11-29) the first paint already beats
  Firebase Hosting (4.1 s vs 4.5 s), and after the first visit only
  `index.html` pays that latency; the rest comes from the browser cache.
