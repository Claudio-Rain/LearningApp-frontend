export type { Category, Collection, LearningItem, ItemLabels, ItemLabelPatch, CardProgress, AttemptLog, ExcludedItem, ContentWidgetSettings } from './types'
export {
  startSyncEngine,
  syncAll,
  syncIfStale,
  syncCategories,
  syncCollections,
  syncLearningItems,
  syncCardProgress,
  syncAttemptLogs
} from './sync/syncEngine'
export { onSyncChanges, onSyncState, getSyncState, type ChangedTables, type SyncState } from './sync/syncEvents'
export { resyncEverything } from './sync/syncEngine'
export {
  createCategory,
  editCategory,
  removeCategory,
  createCollection,
  editCollection,
  removeCollection,
  createLearningItem,
  editLearningItem,
  setLearningItemLabels,
  setLearningItemPriority,
  setLearningItemDifficulty,
  setLearningItemPositions,
  removeLearningItem,
  createCardProgress,
  updateCardProgress,
  deleteCardProgress,
  createAttemptLog,
  updateAttemptLog,
  deleteAttemptLog,
  createExcludedItem,
  createExcludedItems,
  removeExcludedItem,
  removeExcludedItems,
  pullContentWidget,
  saveContentWidget,
  pushContentWidget,
  syncContentWidget,
  clearStudyHistoryForItems
} from './operations'
export {
  getCategories,
  updateCategory,
  getCollections,
  getLearningItem,
  getLearningItems,
  getAllLearningItems,
  getLearningItemsIn,
  getItemRefs,
  updateCollection,
  updateLearningItem,
  updateLearningItemTitle,
  getCardProgress,
  getAllCardProgress,
  getAttemptLogs,
  getAllAttemptLogs,
  getAllExcludedItems,
  getLocalContentWidget,
  // Local-only progress write (no inline remote round-trip); callers that want a
  // snappy UI write this and let a background syncCardProgress() push to Firebase.
  updateCardProgress as updateLocalCardProgress
} from './local'