// The one place that talks to the app's own API (LearningApp-backend). The
// other remote/ modules call these helpers instead of Firestore.
//
// Plain fetch rather than a library: it works the same in the web app, the
// extension pages and the extension's background service worker (which has
// no XMLHttpRequest), and what we need from it fits in this file.

/**
 * The API key, baked in at build time: `deploy.sh` reads it from the server
 * and passes it to the build, so nobody has to enter it. It's visible to
 * anyone who reads the bundle. It keeps out bots probing /api blindly, not a
 * person who looks. Real sign-in is a separate, later epic. Unset in
 * `npm run dev`, where the local backend doesn't ask for one.
 */
function serverApiKey(): string | undefined {
  return import.meta.env.VITE_SERVER_API_KEY || undefined
}

/** Where the API lives when the app isn't served by it (the Chrome extension). */
export const PRODUCTION_ORIGIN = 'https://learningapp.alwaysdata.net'

const DEFAULT_TIMEOUT_MS = 30_000

/**
 * Base URL of the API.
 * - Web app: the same origin it was loaded from, so no CORS. That's the API
 *   itself in production, and the Vite dev server in `npm run dev`, which
 *   proxies /api to the local backend (vite.config.ts).
 * - Extension pages and its service worker (chrome-extension://…): the
 *   production server; its origin is allowed by the API's CORS settings.
 */
export function apiBaseUrl(loc: { protocol: string; origin: string } | undefined = globalThis.location): string {
  if (!loc || loc.protocol === 'chrome-extension:') return `${PRODUCTION_ORIGIN}/api`
  return `${loc.origin}/api`
}

export type ApiErrorKind =
  | 'unauthorized' // 401: the key is missing or wrong
  | 'unreachable'  // no response at all: offline, DNS, server down
  | 'timeout'      // no answer within the time limit
  | 'not-found'    // 404
  | 'server'       // 5xx, or a reply that isn't valid JSON
  | 'rejected'     // any other 4xx (validation, rate limit…)

export class ApiError extends Error {
  readonly kind: ApiErrorKind
  readonly status?: number

  constructor(kind: ApiErrorKind, message: string, status?: number) {
    super(message)
    this.name = 'ApiError'
    this.kind = kind
    this.status = status
  }
}

export interface RequestOptions {
  /** Resolve with `undefined` on a 404 instead of throwing (e.g. a setting never saved). */
  allowNotFound?: boolean
  timeoutMs?: number
  /**
   * Called as the reply arrives, with the bytes read so far. (No total: the
   * server compresses replies, so Content-Length isn't the size we read.)
   */
  onProgress?: (bytes: number) => void
}

/** The reply body as text, reporting bytes as they arrive when asked to. */
async function readText(res: Response, onProgress?: (bytes: number) => void): Promise<string> {
  if (!onProgress || !res.body) return res.text()
  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let text = ''
  let bytes = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    bytes += value.byteLength
    text += decoder.decode(value, { stream: true })
    onProgress(bytes)
  }
  return text + decoder.decode()
}

/**
 * Send one request and return the parsed JSON body, or `undefined` for an
 * empty one (204). `path` is relative to the API root, e.g. `collections` or
 * `learningitems/${encodeURIComponent(id)}`; callers encode the ids they put
 * in it. Throws an ApiError for anything but a 2xx.
 */
export async function apiRequest<T>(
  method: string,
  path: string,
  body?: unknown,
  options: RequestOptions = {},
): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' }
  const key = serverApiKey()
  if (key) headers['X-Api-Key'] = key
  if (body !== undefined) headers['Content-Type'] = 'application/json'

  const controller = new AbortController()
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  const label = `${method} /${path}`

  let res: Response
  try {
    res = await fetch(`${apiBaseUrl()}/${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    })
  } catch (err) {
    if (controller.signal.aborted) {
      throw new ApiError('timeout', `${label}: no answer after ${timeoutMs / 1000} s`)
    }
    throw new ApiError('unreachable', `${label}: can't reach the server (${(err as Error).message})`)
  } finally {
    clearTimeout(timer)
  }

  if (res.status === 404 && options.allowNotFound) return undefined as T
  if (!res.ok) throw await errorFor(res, label)

  const text = await readText(res, options.onProgress)
  if (!text) return undefined as T
  try {
    return JSON.parse(text) as T
  } catch {
    throw new ApiError('server', `${label}: the server sent a reply that isn't JSON`, res.status)
  }
}

async function errorFor(res: Response, label: string): Promise<ApiError> {
  const detail = (await res.text().catch(() => '')).slice(0, 300)
  const suffix = detail ? `: ${detail}` : ''
  if (res.status === 401) {
    return new ApiError('unauthorized', `${label}: the server rejected the API key (401)`, 401)
  }
  if (res.status === 404) return new ApiError('not-found', `${label}: not found (404)`, 404)
  if (res.status >= 500) return new ApiError('server', `${label}: server error ${res.status}${suffix}`, res.status)
  return new ApiError('rejected', `${label}: refused with ${res.status}${suffix}`, res.status)
}

export const api = {
  get: <T>(path: string, options?: RequestOptions) => apiRequest<T>('GET', path, undefined, options),
  post: <T>(path: string, body: unknown, options?: RequestOptions) => apiRequest<T>('POST', path, body, options),
  put: <T = void>(path: string, body: unknown, options?: RequestOptions) => apiRequest<T>('PUT', path, body, options),
  patch: (path: string, body: unknown, options?: RequestOptions) => apiRequest<void>('PATCH', path, body, options),
  delete: (path: string, options?: RequestOptions) => apiRequest<void>('DELETE', path, undefined, options),
}
