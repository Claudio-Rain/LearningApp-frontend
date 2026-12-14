import * as local from '../local'
import * as remote from '../remote'
import type { SyncTable } from '../remote/sync'
import type { SyncedRow } from './planChanges'
import type { UnsentRows } from '../local/syncChanges'
import { setSyncStep } from './syncEvents'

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
  const chunks = chunkUnsent(await local.getUnsentRows())
  const total = chunks.reduce((sum, c) => sum + Object.values(c).reduce((s, list) => s + (list?.length ?? 0), 0), 0)
  for (const [i, chunk] of chunks.entries()) {
    const part = chunks.length > 1 ? ` (${i + 1} of ${chunks.length})` : ''
    setSyncStep(`Uploading ${total.toLocaleString()} ${total === 1 ? 'change' : 'changes'}${part}`)
    await remote.pushChanges(chunk)
    await local.markRowsSynced(chunk)
  }
}
