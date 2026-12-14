import * as local from '../local'
import * as remote from '../remote'
import type { SyncTable } from '../remote/sync'
import type { SyncedRow } from './planChanges'
import type { UnsentRows } from '../local/syncChanges'

/** Roughly how much JSON one push request carries; cards with audio weigh up to ~400 KB each. */
const CHUNK_BYTES = 4 * 1024 * 1024

/**
 * Split the rows to upload into requests of about `maxBytes` of JSON each (a
 * row bigger than that goes alone). Order is kept: table by table, row by row.
 */
export function chunkUnsent(rows: UnsentRows, maxBytes = CHUNK_BYTES): UnsentRows[] {
  const chunks: UnsentRows[] = []
  let chunk: UnsentRows = {}
  let size = 0
  for (const [table, list] of Object.entries(rows) as [SyncTable, SyncedRow[]][]) {
    for (const row of list) {
      const rowSize = JSON.stringify(row).length
      if (size > 0 && size + rowSize > maxBytes) {
        chunks.push(chunk)
        chunk = {}
        size = 0
      }
      ;(chunk[table] ??= []).push(row)
      size += rowSize
    }
  }
  if (size > 0) chunks.push(chunk)
  return chunks
}

/**
 * Upload every local change not sent yet: one request (a few for big
 * backlogs) instead of one per row. Each request is saved whole or not at
 * all; the rows of the ones that went through are marked synced, the rest
 * stay pending for the next sync.
 */
export async function pushPending(): Promise<void> {
  for (const chunk of chunkUnsent(await local.getUnsentRows())) {
    await remote.pushChanges(chunk)
    await local.markRowsSynced(chunk)
  }
}
