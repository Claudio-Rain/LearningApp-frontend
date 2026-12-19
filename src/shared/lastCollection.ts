// The collection last opened in this tab, so the collections list can come back
// to it (its row expanded, scrolled into view, highlighted) however one returns:
// the back button, the app bar, a breadcrumb.
const KEY = 'lastOpenedCollection'

export const setLastCollection = (id: string) => sessionStorage.setItem(KEY, id)
export const getLastCollection = (): string | null => sessionStorage.getItem(KEY)
