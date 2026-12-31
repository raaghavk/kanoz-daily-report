import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const store = new Map()

function mockCacheApi() {
  const cache = {
    match: vi.fn(async (url) => {
      if (!store.has(url)) return undefined
      return { arrayBuffer: async () => store.get(url) }
    }),
    put: vi.fn(async (url, res) => {
      store.set(url, await res.arrayBuffer())
    }),
    delete: vi.fn(async (url) => store.delete(url)),
  }
  vi.stubGlobal('caches', { open: vi.fn(async () => cache) })
  return cache
}

describe('loadCachedBuffer', () => {
  beforeEach(() => {
    store.clear()
    vi.stubGlobal('indexedDB', undefined)
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.resetModules()
  })

  it('caches only after a successful decode', async () => {
    mockCacheApi()
    const payload = new Uint8Array([1, 2, 3, 4]).buffer
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      headers: new Headers({ 'content-length': '4' }),
      body: null,
      arrayBuffer: async () => payload,
    })))
    const { loadCachedBuffer } = await import('../modelCache')
    const out = await loadCachedBuffer('https://example.test/model.bin', { bytesHint: 4 })
    expect(out.byteLength).toBe(4)
    expect(store.has('https://example.test/model.bin')).toBe(true)
  })

  it('does not cache a gzip payload that fails to decompress', async () => {
    mockCacheApi()
    const fakeGzip = new Uint8Array([0x1f, 0x8b, 0x00, 0x00]).buffer
    vi.stubGlobal('DecompressionStream', class {
      constructor() { throw new Error('bad gzip') }
    })
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      headers: new Headers(),
      body: null,
      arrayBuffer: async () => fakeGzip,
    })))
    const { loadCachedBuffer } = await import('../modelCache')
    await expect(loadCachedBuffer('https://example.test/bad.gz')).rejects.toThrow(/decompress/i)
    expect(store.has('https://example.test/bad.gz')).toBe(false)
  })

  it('evicts a corrupt cached gzip and refetches', async () => {
    mockCacheApi()
    const bad = new Uint8Array([0x1f, 0x8b, 0x00]).buffer
    const good = new Uint8Array([9, 9, 9]).buffer
    store.set('https://example.test/m.gz', bad)
    vi.stubGlobal('DecompressionStream', class {
      constructor() { throw new Error('bad gzip') }
    })
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      headers: new Headers(),
      body: null,
      arrayBuffer: async () => good,
    })))
    const { loadCachedBuffer } = await import('../modelCache')
    // First gunzip of cache throws, evicts, refetch is not gzip so returns raw
    const out = await loadCachedBuffer('https://example.test/m.gz')
    expect(new Uint8Array(out)[0]).toBe(9)
  })
})
