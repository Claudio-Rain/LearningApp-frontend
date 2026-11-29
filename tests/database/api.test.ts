import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

vi.mock('@/database/remote/serverKey', () => ({ getServerApiKey: vi.fn() }))

import { api, apiBaseUrl, ApiError, PRODUCTION_ORIGIN } from '@/database/remote/api'
import { getServerApiKey } from '@/database/remote/serverKey'

const WEB = { protocol: 'https:', origin: 'https://learningapp.alwaysdata.net' }

const fetchMock = vi.fn()

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
  vi.stubGlobal('location', WEB)
  vi.mocked(getServerApiKey).mockResolvedValue('secret-key')
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

/** The url and init of the first fetch call. */
function firstCall(): [string, RequestInit & { headers: Record<string, string> }] {
  const call = fetchMock.mock.calls[0]
  if (!call) throw new Error('fetch was not called')
  return call as [string, RequestInit & { headers: Record<string, string> }]
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

/** The error a call rejects with, so its fields can be checked. */
async function failure(promise: Promise<unknown>): Promise<ApiError> {
  try {
    await promise
  } catch (err) {
    expect(err).toBeInstanceOf(ApiError)
    return err as ApiError
  }
  throw new Error('expected the call to fail')
}

describe('apiBaseUrl', () => {
  it('uses the page origin for the web app and the dev server', () => {
    expect(apiBaseUrl(WEB)).toBe('https://learningapp.alwaysdata.net/api')
    expect(apiBaseUrl({ protocol: 'http:', origin: 'http://localhost:5173' })).toBe('http://localhost:5173/api')
  })

  it('uses the production server from the extension and its service worker', () => {
    expect(apiBaseUrl({ protocol: 'chrome-extension:', origin: 'chrome-extension://abcdef' })).toBe(`${PRODUCTION_ORIGIN}/api`)
    expect(apiBaseUrl(undefined)).toBe(`${PRODUCTION_ORIGIN}/api`)
  })
})

describe('api requests', () => {
  it('sends the key and returns the parsed JSON', async () => {
    fetchMock.mockResolvedValue(json([{ id: 'c1' }]))

    await expect(api.get('collections')).resolves.toEqual([{ id: 'c1' }])

    const [url, init] = firstCall()
    expect(url).toBe('https://learningapp.alwaysdata.net/api/collections')
    expect(init.method).toBe('GET')
    expect(init.headers['X-Api-Key']).toBe('secret-key')
    expect(init.headers['Content-Type']).toBeUndefined()
    expect(init.body).toBeUndefined()
  })

  it('sends a body as JSON', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }))

    await expect(api.put('categories/x1', { title: 'Math' })).resolves.toBeUndefined()

    const [, init] = firstCall()
    expect(init.method).toBe('PUT')
    expect(init.headers['Content-Type']).toBe('application/json')
    expect(init.body).toBe('{"title":"Math"}')
  })

  it('returns the new id from a POST', async () => {
    fetchMock.mockResolvedValue(json('new-id', 201))
    await expect(api.post<string>('learningitems', { title: 't' })).resolves.toBe('new-id')
  })

  it('leaves the key header out when no key is stored', async () => {
    vi.mocked(getServerApiKey).mockResolvedValue(null)
    fetchMock.mockResolvedValue(json([]))

    await api.get('collections')

    expect(firstCall()[1].headers['X-Api-Key']).toBeUndefined()
  })
})

describe('api errors', () => {
  it('reports a rejected key as unauthorized', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 401 }))
    const err = await failure(api.get('collections'))
    expect(err.kind).toBe('unauthorized')
    expect(err.status).toBe(401)
  })

  it('reports a failed connection as unreachable', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))
    expect((await failure(api.get('collections'))).kind).toBe('unreachable')
  })

  it('reports 5xx as a server error, with what the server said', async () => {
    fetchMock.mockResolvedValue(new Response('boom', { status: 500 }))
    const err = await failure(api.get('collections'))
    expect(err.kind).toBe('server')
    expect(err.message).toContain('boom')
  })

  it('reports other 4xx as rejected', async () => {
    fetchMock.mockResolvedValue(new Response('too many', { status: 429 }))
    const err = await failure(api.get('collections'))
    expect(err.kind).toBe('rejected')
    expect(err.status).toBe(429)
  })

  it('throws on 404 unless the caller allows it', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 404 }))
    expect((await failure(api.get('settings/content_widget'))).kind).toBe('not-found')

    fetchMock.mockResolvedValue(new Response(null, { status: 404 }))
    await expect(api.get('settings/content_widget', { allowNotFound: true })).resolves.toBeUndefined()
  })

  it('reports a reply that is not JSON as a server error', async () => {
    fetchMock.mockResolvedValue(new Response('<html>proxy error</html>', { status: 200 }))
    expect((await failure(api.get('collections'))).kind).toBe('server')
  })

  it('gives up after the time limit', async () => {
    fetchMock.mockImplementation((_url: string, init: RequestInit) =>
      new Promise((_resolve, reject) => {
        init.signal!.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
      }))

    const err = await failure(api.get('collections', { timeoutMs: 20 }))
    expect(err.kind).toBe('timeout')
  })
})
