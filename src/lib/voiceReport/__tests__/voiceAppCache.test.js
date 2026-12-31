import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { VOICE_REPORT_STORAGE_KEY } from '../flag'

describe('precacheVoiceAppChunks', () => {
  const store = new Map()
  const fetchMock = vi.fn()

  beforeEach(() => {
    store.clear()
    fetchMock.mockReset()
    vi.stubGlobal('fetch', fetchMock)
    vi.stubGlobal('caches', {
      open: vi.fn(async () => ({
        match: vi.fn(async (url) => (store.has(url) ? { ok: true } : undefined)),
        put: vi.fn(async (url) => { store.set(url, true) }),
      })),
    })
  })

  afterEach(() => {
    localStorage.removeItem(VOICE_REPORT_STORAGE_KEY)
    vi.unstubAllGlobals()
    vi.resetModules()
  })

  it('does not fetch chunks when the voice flag is off', async () => {
    const { precacheVoiceAppChunks } = await import('../voiceAppCache')
    const out = await precacheVoiceAppChunks(['https://example.test/VoiceReportModal.js'])
    expect(out.skipped).toBe(true)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('caches lazy voice chunks after the flag is on', async () => {
    localStorage.setItem(VOICE_REPORT_STORAGE_KEY, '1')
    fetchMock.mockResolvedValue({ ok: true, clone() { return this } })
    const { precacheVoiceAppChunks } = await import('../voiceAppCache')
    const url = 'https://example.test/assets/VoiceReportModal-abc.js'
    const out = await precacheVoiceAppChunks([url])
    expect(out.skipped).toBe(false)
    expect(out.cached).toBeGreaterThan(0)
    expect(fetchMock).toHaveBeenCalled()
    expect(store.has(url)).toBe(true)
  })
})
