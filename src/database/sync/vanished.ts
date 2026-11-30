/**
 * Ids of local records that were deleted on the server, so a pull can drop them
 * from the local cache. Same rule as learning items (docs/sync-deletion-cases.md):
 * a `synced` (or status-less) record missing from remote is gone; a `pending` /
 * `error` one is a local change not uploaded yet, so it's kept.
 */
export function vanishedIds<T extends { id?: string; syncStatus?: string }>(
  localRecords: T[],
  remoteIds: ReadonlySet<string | undefined>,
): string[] {
  return localRecords
    .filter(r => r.id && !remoteIds.has(r.id) && (r.syncStatus === 'synced' || r.syncStatus === undefined))
    .map(r => r.id!)
}
