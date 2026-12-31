import { ref } from 'vue'
import { getAllCardProgress, getAllExcludedItems, getItemRefs } from '@/database'
import { tierCountsByCollection, type TierCounts } from '@/utils/collectionProgress'

/**
 * Each collection's items per strength tier, for the progress column. Read
 * from the local store, so it's quick; reload after a pull to pick up study
 * done on another device. Cards excluded from study don't count: Study never
 * shows them, so with them in, a collection could never reach 100%.
 */
export function useCollectionProgress() {
  const tiersByCollection = ref(new Map<string, TierCounts>())

  const loadProgress = async () => {
    const [items, progress, excluded] = await Promise.all([getItemRefs(), getAllCardProgress(), getAllExcludedItems()])
    const hidden = new Set(excluded.map(e => e.learningItemId))
    const strength = new Map(progress.map(p => [p.learning_item_id, p.strength_score]))
    tiersByCollection.value = tierCountsByCollection(items.filter(i => !hidden.has(i.id)), strength)
  }

  return { tiersByCollection, loadProgress }
}
