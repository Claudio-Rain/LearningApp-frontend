// The key that lets this device use the app's own API (LearningApp-backend).
//
// It's entered once per device and stored only there, never in the built
// bundle, which anyone can download. Same storage as the Claude key
// (utils/claude/apiKey.ts): chrome.storage.local, so the extension's
// background service worker (which has no localStorage) can read it too,
// falling back to localStorage under `npm run dev`.

const KEY_STORAGE = 'server_api_key'

interface KeyStore {
  get(key: string): Promise<Record<string, string | undefined>>
  set(items: Record<string, string>): Promise<void>
  remove(key: string): Promise<void>
}

const chromeStorage: KeyStore | null =
  (globalThis as { chrome?: { storage?: { local?: KeyStore } } }).chrome?.storage?.local ?? null

export async function getServerApiKey(): Promise<string | null> {
  if (chromeStorage) {
    const data = await chromeStorage.get(KEY_STORAGE)
    return data?.[KEY_STORAGE] || null
  }
  return globalThis.localStorage?.getItem(KEY_STORAGE) || null
}

export async function setServerApiKey(key: string): Promise<void> {
  const value = key.trim()
  if (chromeStorage) await chromeStorage.set({ [KEY_STORAGE]: value })
  else globalThis.localStorage?.setItem(KEY_STORAGE, value)
}

export async function clearServerApiKey(): Promise<void> {
  if (chromeStorage) await chromeStorage.remove(KEY_STORAGE)
  else globalThis.localStorage?.removeItem(KEY_STORAGE)
}
