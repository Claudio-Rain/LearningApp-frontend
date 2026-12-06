// Public links to single cards (LearningApp-backend's SharesController).
// Online only: a link only means something once the server has it, so these
// don't go through the local database or the sync engine.
import type { JSONContent } from '@tiptap/vue-3'
import { api, apiBaseUrl } from './api'
import { byId } from './rows'

const ROUTE = 'learningitems'

export interface ShareCover {
  /** base64, no data: prefix */
  data: string
  type: 'image/png' | 'image/jpeg'
}

/** What anyone with the link sees. */
export interface SharedCard {
  title: string
  titleContent?: JSONContent
  content?: JSONContent
  collectionTitle?: string
  hasCover: boolean
}

/** The card's link token, or undefined when it isn't shared. */
export async function getShareToken(remoteId: string): Promise<string | undefined> {
  const info = await api.get<{ token: string } | undefined>(`${byId(ROUTE, remoteId)}/share`, { allowNotFound: true })
  return info?.token
}

/** Shares the card (or refreshes its cover) and returns its token; the same card keeps the same link. */
export async function shareLearningItem(remoteId: string, cover: ShareCover | null): Promise<string> {
  const info = await api.put<{ token: string }>(`${byId(ROUTE, remoteId)}/share`, { cover: cover?.data ?? null, coverType: cover?.type ?? null })
  return info.token
}

/** Revokes the card's link; anyone holding it gets "not available" from now on. */
export async function unshareLearningItem(remoteId: string): Promise<void> {
  await api.delete(`${byId(ROUTE, remoteId)}/share`)
}

/** The shared card, or undefined when the link is unknown or revoked. Needs no key. */
export async function getSharedCard(token: string): Promise<SharedCard | undefined> {
  return api.get<SharedCard | undefined>(`public/shares/${encodeURIComponent(token)}`, { allowNotFound: true })
}

/** The shared card's collection: titles in order, and where the shared card sits. */
export interface SharedCollection {
  title?: string
  start: number
  items: { title: string; titleContent?: JSONContent }[]
}

export async function getSharedCollection(token: string): Promise<SharedCollection | undefined> {
  return api.get<SharedCollection | undefined>(`public/shares/${encodeURIComponent(token)}/collection`, { allowNotFound: true })
}

/** One card of the shared card's collection, by its place in that order. */
export async function getSharedSibling(token: string, index: number): Promise<SharedCard | undefined> {
  return api.get<SharedCard | undefined>(`public/shares/${encodeURIComponent(token)}/collection/${index}`, { allowNotFound: true })
}

/** The page anyone can open: /s/<token>, on the server that serves the app. */
export function shareUrl(token: string): string {
  return `${apiBaseUrl().replace(/\/api$/, '')}/s/${encodeURIComponent(token)}`
}
