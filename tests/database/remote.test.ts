// Each remote/ function sends the request the backend expects (method, path,
// body) and hands back rows shaped like the Firestore version did.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import * as remote from '@/database/remote'

const fetchMock = vi.fn()

beforeEach(() => {
  fetchMock.mockReset()
  fetchMock.mockImplementation(async () => new Response(null, { status: 204 }))
  vi.stubGlobal('fetch', fetchMock)
  vi.stubGlobal('location', { protocol: 'https:', origin: 'https://app.test' })
})

afterEach(() => vi.unstubAllGlobals())

const respond = (body: unknown, status = 200) =>
  fetchMock.mockImplementationOnce(async () => new Response(JSON.stringify(body), { status }))

/** Method, path (relative to /api) and parsed body of each request made. */
function requests() {
  return (fetchMock.mock.calls as [string, RequestInit][]).map(([url, init]) => ({
    method: init.method,
    path: url.replace('https://app.test/api/', ''),
    body: init.body === undefined ? undefined : JSON.parse(init.body as string),
  }))
}

describe('reads', () => {
  it('returns rows with remoteId set to the server id', async () => {
    respond([{ id: 'c1', title: 'Math' }])
    await expect(remote.getCategories()).resolves.toEqual([{ id: 'c1', remoteId: 'c1', title: 'Math' }])
    expect(requests()).toEqual([{ method: 'GET', path: 'categories', body: undefined }])
  })

  it.each([
    ['getCollections', () => remote.getCollections(), 'collections'],
    ['getAllLearningItems', () => remote.getAllLearningItems(), 'learningitems'],
    ['getAllCardProgress', () => remote.getAllCardProgress(), 'cardprogress'],
    ['getAllAttemptLogs', () => remote.getAllAttemptLogs(), 'attemptlogs'],
    ['getExcludedItems', () => remote.getExcludedItems(), 'excludeditems'],
  ])('%s reads the whole table', async (_name, call, path) => {
    respond([{ id: 'x' }])
    const rows = await call()
    expect(rows).toEqual([{ id: 'x', remoteId: 'x' }])
    expect(requests()[0]).toMatchObject({ method: 'GET', path })
  })

  it('filters by collection or item, encoding the id', async () => {
    respond([])
    await remote.getLearningItems('col/1')
    respond([])
    await remote.getAttemptLogs('item 1')
    expect(requests().map(r => r.path)).toEqual([
      'learningitems?collectionId=col%2F1',
      'attemptlogs?learningItemId=item%201',
    ])
  })

  it('getCardProgress returns the first row, or undefined when there is none', async () => {
    respond([{ id: 'p1', learning_item_id: 'i1' }])
    await expect(remote.getCardProgress('i1')).resolves.toEqual({ id: 'p1', remoteId: 'p1', learning_item_id: 'i1' })
    respond([])
    await expect(remote.getCardProgress('i2')).resolves.toBeUndefined()
    expect(requests()[0]?.path).toBe('cardprogress?learningItemId=i1')
  })

  it('content-widget settings are null when never saved (404)', async () => {
    respond(null, 404)
    await expect(remote.getContentWidgetSettings()).resolves.toBeNull()
    respond({ enabled: true })
    await expect(remote.getContentWidgetSettings()).resolves.toEqual({ enabled: true })
  })
})

describe('writes', () => {
  it('a full save PUTs under the local id, without device-only fields', async () => {
    await remote.setLearningItem({
      id: 'i1', remoteId: 'i1', syncStatus: 'pending', collectionId: 'c1', title: 'T', lastModified: 'now',
    } as never)
    expect(requests()).toEqual([
      { method: 'PUT', path: 'learningitems/i1', body: { collectionId: 'c1', title: 'T', lastModified: 'now' } },
    ])
  })

  it.each([
    ['setCategory', () => remote.setCategory({ id: 'a', title: 't' } as never), 'categories/a'],
    ['setCollection', () => remote.setCollection({ id: 'a', title: 't' } as never), 'collections/a'],
    ['setCardProgress', () => remote.setCardProgress({ id: 'a' } as never), 'cardprogress/a'],
    ['setAttemptLog', () => remote.setAttemptLog({ id: 'a' } as never), 'attemptlogs/a'],
    ['setExcludedItem', () => remote.setExcludedItem({ id: 'a' } as never), 'excludeditems/a'],
  ])('%s PUTs to its row', async (_name, call, path) => {
    await call()
    expect(requests()[0]).toMatchObject({ method: 'PUT', path })
  })

  it('an add POSTs and returns the id the server picked', async () => {
    respond('new-id', 201)
    await expect(remote.addCollection({ title: 'New' } as never)).resolves.toBe('new-id')
    expect(requests()[0]).toEqual({ method: 'POST', path: 'collections', body: { title: 'New' } })
  })

  it.each([
    ['deleteCategory', () => remote.deleteCategory('a'), 'categories/a'],
    ['deleteCollection', () => remote.deleteCollection('a'), 'collections/a'],
    ['deleteLearningItem', () => remote.deleteLearningItem('a'), 'learningitems/a'],
    ['deleteCardProgress', () => remote.deleteCardProgress('a'), 'cardprogress/a'],
    ['deleteAttemptLog', () => remote.deleteAttemptLog('a'), 'attemptlogs/a'],
    ['deleteExcludedItem', () => remote.deleteExcludedItem('a'), 'excludeditems/a'],
    ['deleteAttemptLogsByItemId', () => remote.deleteAttemptLogsByItemId('i1'), 'attemptlogs?learningItemId=i1'],
  ])('%s sends one DELETE', async (_name, call, path) => {
    await call()
    expect(requests()).toEqual([{ method: 'DELETE', path, body: undefined }])
  })

  it('title: both halves at once, null clears the rich title', async () => {
    await remote.updateLearningItemTitle('i1', 'Plain')
    const [req] = requests()
    expect(req).toMatchObject({ method: 'PATCH', path: 'learningitems/i1/title' })
    expect(req?.body).toMatchObject({ title: 'Plain', titleContent: null })
    expect(typeof req?.body.lastModified).toBe('string')
  })

  it('labels: only the keys given, keeping null as an explicit clear', async () => {
    await remote.updateLearningItemLabels('i1', { priority: 3, difficulty: null, lastModified: 'now' } as never)
    expect(requests()).toEqual([
      { method: 'PATCH', path: 'learningitems/i1/labels', body: { priority: 3, difficulty: null, lastModified: 'now' } },
    ])
  })

  it('positions: all in one request', async () => {
    const writes = Array.from({ length: 700 }, (_, i) => ({ id: `i${i}`, position: i }))
    await remote.updateLearningItemPositions(writes, 'now')
    expect(requests()).toEqual([
      { method: 'PATCH', path: 'learningitems/positions', body: { writes, lastModified: 'now' } },
    ])
  })

  it('excluded items: batches of 500, each row keeping its id', async () => {
    const items = Array.from({ length: 1201 }, (_, i) => ({ id: `e${i}`, learningItemId: `i${i}`, syncStatus: 'pending' }))
    await remote.setExcludedItems(items as never)

    const reqs = requests()
    expect(reqs.map(r => [r.method, r.path, r.body.length])).toEqual([
      ['PUT', 'excludeditems', 500],
      ['PUT', 'excludeditems', 500],
      ['PUT', 'excludeditems', 201],
    ])
    expect(reqs[0]?.body[0]).toEqual({ id: 'e0', learningItemId: 'i0' })
  })

  it('content-widget settings PUT as they are', async () => {
    await remote.setContentWidgetSettings({ enabled: true } as never)
    expect(requests()).toEqual([{ method: 'PUT', path: 'settings/content_widget', body: { enabled: true } }])
  })
})
