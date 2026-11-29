// remote/ against a real, LOCAL backend with real data. Opt-in:
//
//   LOCAL_API=http://localhost:5000 npx vitest run tests/database/remote.integration.test.ts
//
// It reads every table and creates, changes and deletes rows of its own
// (ids starting with "it-test-"), cleaning them up afterwards. It refuses
// any address that isn't localhost, so it can never write to production.
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest'
import * as remote from '@/database/remote'
import type { AttemptLog, CardProgress, Category, Collection, ExcludedItem, LearningItem } from '@/database/types'

const base = process.env.LOCAL_API
const isLocal = !!base && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(base)
if (base && !isLocal) throw new Error(`LOCAL_API must be a localhost address, got ${base}`)

const ID = 'it-test-' + Date.now()
const now = () => new Date().toISOString()

// Complete rows, typed, so the compiler checks them like the app's own writes.
const category = (): Category => ({ id: `${ID}-cat`, title: 'Integration test', dateCreated: now(), lastModified: now() })
const collection = (): Collection => ({
  id: `${ID}-col`, title: 'Integration test', dateCreated: now(), lastModified: now(), numberOfItems: 0,
})
const learningItem = (): LearningItem => ({
  id: `${ID}-item`, collectionId: `${ID}-col`, title: 'Before', dateCreated: now(), lastModified: now(),
  content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'body' }] }] },
  titleContent: { type: 'doc', content: [] }, priority: 2, difficulty: 4, position: 1,
})
const progress = (): CardProgress => ({
  id: `${ID}-prog`, learning_item_id: `${ID}-item`, strength_score: 0.5, last_reviewed_at: now(),
  weighted_attempts: 1, total_attempts: 1,
})
const attemptLog = (n: number): AttemptLog => ({
  id: `${ID}-log${n}`, learning_item_id: `${ID}-item`, is_correct: true, ease_score: 0.1, created_at: now(),
})
const exclusion = (): ExcludedItem => ({
  id: `${ID}-excl`, learningItemId: `${ID}-item`, dateCreated: now(), lastModified: now(),
})

describe.skipIf(!isLocal)('remote/ against the local backend', () => {
  beforeAll(() => {
    const url = new URL(base!)
    vi.stubGlobal('location', { protocol: url.protocol, origin: url.origin })
  })

  afterAll(async () => {
    // Whatever a failed test left behind.
    await remote.deleteAttemptLogsByItemId(`${ID}-item`)
    await remote.deleteExcludedItem(`${ID}-excl`)
    await remote.deleteLearningItem(`${ID}-item`)
    await remote.deleteCollection(`${ID}-col`)
    await remote.deleteCategory(`${ID}-cat`)
    vi.unstubAllGlobals()
  })

  it('reads every table', async () => {
    const counts = {
      categories: (await remote.getCategories()).length,
      collections: (await remote.getCollections()).length,
      learningItems: (await remote.getAllLearningItems()).length,
      cardProgress: (await remote.getAllCardProgress()).length,
      attemptLogs: (await remote.getAllAttemptLogs()).length,
      excludedItems: (await remote.getExcludedItems()).length,
    }
    console.log('rows on the local server:', counts)
    for (const n of Object.values(counts)) expect(n).toBeGreaterThan(0)
    expect(await remote.getContentWidgetSettings()).not.toBeNull()
  })

  it('a card with diagrams, plots and callouts comes back identical after a save', async () => {
    const items = await remote.getAllLearningItems()
    const rich = items.find(i => {
      const json = JSON.stringify(i.content ?? '')
      return json.includes('"diagram"') && json.includes('"functionPlot"')
    }) ?? items.find(i => JSON.stringify(i.content ?? '').includes('"diagram"'))
    expect(rich).toBeDefined()

    const copy = { ...rich!, id: `${ID}-item`, remoteId: undefined, collectionId: `${ID}-col` } as LearningItem
    await remote.setLearningItem(copy)
    const [back] = await remote.getLearningItems(`${ID}-col`)
    expect(back?.content).toEqual(rich!.content)
    expect(back?.title).toBe(rich!.title)
    await remote.deleteLearningItem(`${ID}-item`)
  })

  it('category and collection: create, read back, delete', async () => {
    await remote.setCategory(category())
    expect((await remote.getCategories()).find(c => c.id === `${ID}-cat`)?.remoteId).toBe(`${ID}-cat`)

    await remote.setCollection(collection())
    expect((await remote.getCollections()).some(c => c.id === `${ID}-col`)).toBe(true)

    await remote.deleteCollection(`${ID}-col`)
    await remote.deleteCategory(`${ID}-cat`)
    expect((await remote.getCategories()).some(c => c.id === `${ID}-cat`)).toBe(false)
  })

  it('learning item: title, labels and positions change only what they should', async () => {
    const item = learningItem()
    await remote.setLearningItem(item)

    await remote.updateLearningItemTitle(`${ID}-item`, 'After')
    await remote.updateLearningItemLabels(`${ID}-item`, { priority: 5, difficulty: null, lastModified: now() })
    await remote.updateLearningItemPositions([{ id: `${ID}-item`, position: 42 }], now())

    const [back] = await remote.getLearningItems(`${ID}-col`)
    expect(back?.title).toBe('After')
    expect(back?.titleContent).toBeUndefined() // cleared with the plain title
    expect(back?.priority).toBe(5)
    expect(back?.difficulty).toBeUndefined() // null cleared it
    expect(back?.position).toBe(42)
    expect(back?.content).toEqual(item.content) // untouched by the partial writes

    await expect(remote.updateLearningItemPositions([{ id: `${ID}-missing`, position: 1 }], now()))
      .rejects.toMatchObject({ kind: 'not-found' })
  })

  it('progress, attempt logs and exclusions of an item', async () => {
    await remote.setCardProgress(progress())
    expect((await remote.getCardProgress(`${ID}-item`))?.remoteId).toBe(`${ID}-prog`)
    await remote.deleteCardProgress(`${ID}-prog`)
    expect(await remote.getCardProgress(`${ID}-item`)).toBeUndefined()

    for (const n of [1, 2, 3]) {
      await remote.setAttemptLog(attemptLog(n))
    }
    expect(await remote.getAttemptLogs(`${ID}-item`)).toHaveLength(3)
    await remote.deleteAttemptLogsByItemId(`${ID}-item`)
    expect(await remote.getAttemptLogs(`${ID}-item`)).toHaveLength(0)

    await remote.setExcludedItems([exclusion()])
    expect((await remote.getExcludedItems()).some(e => e.id === `${ID}-excl`)).toBe(true)
    await remote.deleteExcludedItem(`${ID}-excl`)
    expect((await remote.getExcludedItems()).some(e => e.id === `${ID}-excl`)).toBe(false)

    await remote.deleteLearningItem(`${ID}-item`)
  })
})
