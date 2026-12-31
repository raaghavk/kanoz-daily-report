/**
 * Runtime-cache the lazy voice JS chunks after the speech model is on disk,
 * so a later offline visit can still open the wizard. No-op when the flag is off.
 * The ~33 MB models stay in CACHE_NAME via modelCache; this only stores app JS.
 */
import { isVoiceReportEnabled } from './flag'
import { CACHE_NAME } from './models'

const VOICE_SCRIPT_RE = /(?:VoiceReport|tinyasr|voiceReport)/i

export function collectVoiceChunkUrls(extra = []) {
  const urls = new Set()
  for (const u of extra) {
    if (u) urls.add(String(u))
  }
  try { urls.add(import.meta.url) } catch { /* */ }
  try { urls.add(new URL('./tinyasr.worker.js', import.meta.url).href) } catch { /* */ }
  if (typeof document !== 'undefined') {
    document.querySelectorAll('script[src]').forEach((el) => {
      if (VOICE_SCRIPT_RE.test(el.src)) urls.add(el.src)
    })
    document.querySelectorAll('link[rel="modulepreload"][href], link[rel="preload"][href]').forEach((el) => {
      if (VOICE_SCRIPT_RE.test(el.href)) urls.add(el.href)
    })
  }
  return [...urls]
}

export async function precacheVoiceAppChunks(extraUrls = []) {
  if (!isVoiceReportEnabled()) return { cached: 0, skipped: true }
  if (typeof caches === 'undefined' || typeof caches.open !== 'function') {
    return { cached: 0, skipped: true }
  }
  const cache = await caches.open(CACHE_NAME)
  const urls = collectVoiceChunkUrls(
    Array.isArray(extraUrls) ? extraUrls : [extraUrls],
  )
  let cached = 0
  for (const url of urls) {
    try {
      const hit = await cache.match(url)
      if (hit) { cached += 1; continue }
      const res = await fetch(url, { credentials: 'same-origin' })
      if (res.ok) {
        await cache.put(url, res)
        cached += 1
      }
    } catch {
      /* network / opaque */
    }
  }
  return { cached, skipped: false }
}
