import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  combineDownloadProgress,
  createWaiter,
  rejectAllWaiters,
  throttle,
  formatListenClock,
  MIC_AUDIO_CONSTRAINTS,
  MAX_LISTEN_MS,
} from '../sessionUtils'

describe('sessionUtils', () => {
  it('enables plant-noise mic processing', () => {
    expect(MIC_AUDIO_CONSTRAINTS.echoCancellation).toBe(true)
    expect(MIC_AUDIO_CONSTRAINTS.noiseSuppression).toBe(true)
    expect(MIC_AUDIO_CONSTRAINTS.autoGainControl).toBe(true)
  })

  it('caps listening at 3 minutes', () => {
    expect(MAX_LISTEN_MS).toBe(180000)
    expect(formatListenClock(0)).toBe('00:00 / 03:00')
    expect(formatListenClock(90000)).toBe('01:30 / 03:00')
    expect(formatListenClock(999999)).toBe('03:00 / 03:00')
  })

  it('sums download progress across files without resetting', () => {
    const sum = combineDownloadProgress({
      wasm: { loaded: 400000, total: 881201 },
      vad: { loaded: 1900000, total: 1900000 },
      model: { loaded: 10e6, total: 31.8e6 },
    })
    expect(sum.loaded).toBe(400000 + 1900000 + 10e6)
    expect(sum.total).toBe(881201 + 1900000 + 31.8e6)
  })

  it('rejects pending waiters so a worker error does not hang', async () => {
    const waiters = { ready: createWaiter(5000) }
    const pending = waiters.ready.promise
    rejectAllWaiters(waiters, new Error('worker boom'))
    await expect(pending).rejects.toThrow('worker boom')
    expect(waiters.ready).toBeUndefined()
  })

  it('does not emit unhandled rejection when a waiter is never awaited', async () => {
    const rejections = []
    const onUnhandled = (ev) => { rejections.push(ev.reason); ev.preventDefault() }
    window.addEventListener('unhandledrejection', onUnhandled)
    const w = createWaiter(5000)
    w.reject(new Error('orphaned stopped waiter'))
    await new Promise(r => setTimeout(r, 20))
    window.removeEventListener('unhandledrejection', onUnhandled)
    expect(rejections).toEqual([])
  })
})

describe('throttle', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('fires at most ~5 times per second', () => {
    const fn = vi.fn()
    const t = throttle(fn, 200)
    for (let i = 0; i < 20; i++) t(i)
    expect(fn).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(200)
    expect(fn.mock.calls.length).toBeLessThanOrEqual(2)
    expect(fn.mock.calls.length).toBeGreaterThanOrEqual(2)
  })

  it('cancel drops a pending trailing call', () => {
    const fn = vi.fn()
    const t = throttle(fn, 200)
    t(1)
    t(2)
    t.cancel()
    vi.advanceTimersByTime(500)
    expect(fn).toHaveBeenCalledTimes(1)
  })
})
