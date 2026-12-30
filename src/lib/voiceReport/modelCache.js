import {
  CACHE_NAME, IDB_NAME, IDB_STORE,
} from './models'

async function gunzip(buf) {
  const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf)
  if (u8.length >= 2 && u8[0] === 0x1f && u8[1] === 0x8b) {
    return new Response(new Blob([u8]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
  }
  return u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength)
}

function openIdb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1)
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(IDB_STORE)) {
        req.result.createObjectStore(IDB_STORE)
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function idbGet(key) {
  try {
    const db = await openIdb()
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly')
      const g = tx.objectStore(IDB_STORE).get(key)
      g.onsuccess = () => resolve(g.result || null)
      g.onerror = () => reject(g.error)
    })
  } catch {
    return null
  }
}

async function idbPut(key, buf) {
  try {
    const db = await openIdb()
    await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite')
      tx.objectStore(IDB_STORE).put(buf, key)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
  } catch {
    /* quota / private mode */
  }
}

async function cacheGet(url) {
  try {
    const cache = await caches.open(CACHE_NAME)
    const hit = await cache.match(url)
    if (hit) return await hit.arrayBuffer()
  } catch { /* Cache API missing */ }
  return idbGet(url)
}

async function cachePut(url, buf) {
  try {
    const cache = await caches.open(CACHE_NAME)
    await cache.put(url, new Response(buf, { headers: { 'Content-Type': 'application/octet-stream' } }))
    return
  } catch { /* fall through */ }
  await idbPut(url, buf)
}

async function fetchWithProgress(url, bytesHint, onProgress) {
  const res = await fetch(url, { mode: 'cors' })
  if (!res.ok) throw new Error(`Download failed (${res.status}) for ${url}`)
  const total = Number(res.headers.get('content-length')) || bytesHint || 0
  if (!res.body || !onProgress) {
    const buf = await res.arrayBuffer()
    onProgress?.({ loaded: buf.byteLength, total: total || buf.byteLength, url })
    return buf
  }
  const reader = res.body.getReader()
  const parts = []
  let loaded = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    parts.push(value)
    loaded += value.length
    onProgress({ loaded, total, url })
  }
  return new Blob(parts).arrayBuffer()
}

/**
 * Fetch `url`, report download progress, gzip-decode, cache the compressed bytes.
 */
export async function loadCachedBuffer(url, { bytesHint = 0, onProgress } = {}) {
  const cached = await cacheGet(url)
  if (cached) {
    onProgress?.({ loaded: cached.byteLength, total: cached.byteLength, url, cached: true })
    return gunzip(cached)
  }
  const compressed = await fetchWithProgress(url, bytesHint, onProgress)
  await cachePut(url, compressed)
  return gunzip(compressed)
}
