// Small helpers shared by the remote/ modules.

/**
 * Rows come back from the API with their id as `id`. The pulls in operations/
 * look for the server's id in `remoteId` (that's where the Firestore doc id
 * used to go), so every row gets it there too.
 */
export function withRemoteId<T extends { id?: string }>(row: T): T & { remoteId: string } {
  return { ...row, remoteId: row.id! }
}

/** `route/<id>`, with the id encoded for a URL. */
export function byId(route: string, id: string): string {
  return `${route}/${encodeURIComponent(id)}`
}

/**
 * What a full save sends: the row without the fields that only exist on this
 * device (`syncStatus`) or that the URL already carries (`id`, `remoteId`).
 */
export function body<T extends { id?: string; remoteId?: string; syncStatus?: unknown }>(row: T) {
  const { id: _id, remoteId: _remoteId, syncStatus: _syncStatus, ...data } = row
  return data
}
