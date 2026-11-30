/**
 * `numberOfItems` is a stored counter that clients bump on add/move/delete, so it
 * drifts (deletes that don't decrement, two devices, edits made on the server).
 * The local items are the truth: after a pull, every collection whose counter
 * disagrees with its real number of items gets corrected.
 */
export function itemCountFixes<C extends { id?: string; numberOfItems: number }>(
  collections: C[],
  items: { collectionId: string }[],
): C[] {
  const counts = new Map<string, number>()
  for (const i of items) counts.set(i.collectionId, (counts.get(i.collectionId) ?? 0) + 1)
  return collections
    .filter(c => c.id && (counts.get(c.id) ?? 0) !== c.numberOfItems)
    .map(c => ({ ...c, numberOfItems: counts.get(c.id!) ?? 0 }))
}
