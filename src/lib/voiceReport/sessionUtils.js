/** Shared TinyASR session helpers (pure, unit-tested). */

export const MIC_AUDIO_CONSTRAINTS = {
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
  channelCount: 1,
}

export const MAX_LISTEN_MS = 3 * 60 * 1000
export const UI_THROTTLE_HZ = 5

export function combineDownloadProgress(byUrl) {
  let loaded = 0
  let total = 0
  for (const p of Object.values(byUrl || {})) {
    loaded += Number(p.loaded) || 0
    total += Number(p.total) || 0
  }
  return { loaded, total }
}

export function createWaiter(ms = 120000) {
  let resolve
  let reject
  let settled = false
  const promise = new Promise((res, rej) => {
    const t = setTimeout(() => {
      if (settled) return
      settled = true
      rej(new Error('Speech engine timed out'))
    }, ms)
    resolve = (v) => {
      if (settled) return
      settled = true
      clearTimeout(t)
      res(v)
    }
    reject = (e) => {
      if (settled) return
      settled = true
      clearTimeout(t)
      rej(e)
    }
  })
  // Always handle so a waiter that is never awaited cannot throw unhandled.
  promise.catch(() => {})
  return { promise, resolve, reject }
}

export function rejectAllWaiters(waiters, err) {
  for (const key of Object.keys(waiters || {})) {
    const w = waiters[key]
    try { w?.reject?.(err) } catch { /* already settled */ }
    delete waiters[key]
  }
}

export function throttle(fn, minIntervalMs = 1000 / UI_THROTTLE_HZ) {
  let last = 0
  let timer = null
  let latest = null
  const invoke = () => {
    last = Date.now()
    timer = null
    const args = latest
    latest = null
    if (args) fn(...args)
  }
  const wrapped = (...args) => {
    latest = args
    const wait = minIntervalMs - (Date.now() - last)
    if (wait <= 0) {
      if (timer) { clearTimeout(timer); timer = null }
      invoke()
    } else if (!timer) {
      timer = setTimeout(invoke, wait)
    }
  }
  wrapped.flush = () => {
    if (timer) { clearTimeout(timer); timer = null }
    if (latest) invoke()
  }
  wrapped.cancel = () => {
    if (timer) clearTimeout(timer)
    timer = null
    latest = null
  }
  return wrapped
}

export function formatListenClock(elapsedMs, maxMs = MAX_LISTEN_MS) {
  const clamped = Math.max(0, Math.min(elapsedMs, maxMs))
  const s = Math.floor(clamped / 1000)
  const mm = String(Math.floor(s / 60)).padStart(2, '0')
  const ss = String(s % 60).padStart(2, '0')
  const cap = Math.floor(maxMs / 1000)
  const capMm = String(Math.floor(cap / 60)).padStart(2, '0')
  const capSs = String(cap % 60).padStart(2, '0')
  return `${mm}:${ss} / ${capMm}:${capSs}`
}

export function stopStream(stream) {
  try { stream?.getTracks?.().forEach(t => t.stop()) } catch { /* */ }
}
