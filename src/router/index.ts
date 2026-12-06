import { createRouter, createWebHashHistory, createWebHistory, type RouteRecordRaw } from 'vue-router'
import CollectionListView from '../views/CollectionListView.vue'
import { isUuid, resolveCode, toCode } from './shortIds'
import { recoverFromStaleBuild } from './staleBuild'

// Only the landing view ships in the entry bundle. Every other view is its own
// chunk, fetched when its route is first visited, so opening the app does not
// download the editor, the charts or the bulk-insert tools up front.
const CollectionItemView = () => import('@/views/CollectionItemView.vue')

const routes: RouteRecordRaw[] = [
  { path: '/', redirect: '/collections' },
  {
    path: '/collections',
    name: 'collections',
    component: CollectionListView
  },
  // Collections and items show short codes (see shortIds.ts): /c/4fK9xQ/1zP3aB.
  {
    path: '/c/:id',
    name: 'collectionView',
    component: CollectionItemView,
    props: true
  },
  {
    path: '/c/:id/:itemId',
    name: 'collectionItemView',
    component: CollectionItemView,
    props: true
  },
  // Older links, with full ids.
  { path: '/collections/:id', redirect: to => ({ name: 'collectionView', params: to.params }) },
  { path: '/collections/:id/:itemId', redirect: to => ({ name: 'collectionItemView', params: to.params }) },
  {
    path: '/study/:id?',
    name: 'study',
    component: () => import('../views/StudyView.vue'),
    props: true
  },
  {
    path: '/progress',
    name: 'progress',
    component: () => import('../views/StudyProgressView.vue')
  },
  {
    path: '/study-options',
    name: 'studyOptions',
    component: () => import('../views/StudyOptionsView.vue')
  },
  {
    path: '/bulk-insert',
    name: 'bulkInsert',
    component: () => import('../views/BulkInsertView.vue')
  },
  // A shared card, open to anyone with the link (see SharedCardView). `public`
  // keeps the app's own chrome (app bar, shortcuts, idle slideshow) off it.
  {
    path: '/s/:token',
    name: 'sharedCard',
    component: () => import('../views/SharedCardView.vue'),
    props: true,
    meta: { public: true }
  },
  {
    path: '/html-bulk-insert',
    name: 'htmlBulkInsert',
    component: () => import('../views/HtmlBulkInsertView.vue')
  }
]

// The web app has clean paths (the server answers every page with index.html);
// the extension's pages can't, so it keeps #/ paths. A saved #/ link to the web
// app moves into the path before the router reads it.
const extension = location.protocol === 'chrome-extension:'
if (!extension && location.hash.startsWith('#/')) history.replaceState(history.state, '', location.hash.slice(1))

const router = createRouter({
  history: extension ? createWebHashHistory() : createWebHistory(),
  routes
})

/** id: collection id(s), comma-separated for study; itemId: an item. */
const PARAMS = { id: 'collections', itemId: 'items' } as const

router.beforeEach(async to => {
  // Full ids (from older links and from every router.push) become codes...
  const params = { ...to.params }
  let changed = false
  for (const key of Object.keys(PARAMS) as (keyof typeof PARAMS)[]) {
    const value = params[key]
    if (typeof value !== 'string' || !value.split(',').some(isUuid)) continue
    params[key] = value.split(',').map(toCode).join(',')
    changed = true
  }
  if (changed) return { name: to.name!, params, query: to.query, hash: to.hash }

  // ...and codes are looked up before the view reads its ids (fromCode).
  await Promise.all((Object.keys(PARAMS) as (keyof typeof PARAMS)[]).flatMap(key => {
    const value = params[key]
    return typeof value === 'string' ? value.split(',').map(part => resolveCode(part, PARAMS[key])) : []
  }))
})

recoverFromStaleBuild(router)

export default router
