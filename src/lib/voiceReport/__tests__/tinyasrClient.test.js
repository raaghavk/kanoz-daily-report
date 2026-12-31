import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createWaiter } from '../sessionUtils'

const loadCachedBuffer = vi.fn()

vi.mock('../modelCache', () => ({
  loadCachedBuffer: (...args) => loadCachedBuffer(...args),
}))

vi.mock('../support', () => ({
  getVoiceSupportError: () => null,
  micDeniedMessage: (err) => err?.message || 'mic denied',
}))

class FakeWorker {
  constructor() {
    this.onmessage = null
    this.onerror = null
  }
  postMessage(msg) {
    queueMicrotask(() => {
      if (msg?.type === 'init') this.onmessage?.({ data: { type: 'ready' } })
      if (msg?.type === 'model') this.onmessage?.({ data: { type: 'loaded' } })
      if (msg?.type === 'stop') this.onmessage?.({ data: { type: 'stopped' } })
      if (msg?.type === 'file') this.onmessage?.({ data: { type: 'filedone', words: [] } })
      if (msg?.type === 'error') this.onerror?.(new Error(msg.text || 'worker'))
    })
  }
  terminate() {}
}

function stubMedia(order, { workletFails = false } = {}) {
  const stop = vi.fn()
  const stream = { getTracks: () => [{ stop }] }
  vi.stubGlobal('navigator', {
    mediaDevices: {
      getUserMedia: vi.fn(async () => {
        order.push('mic')
        return stream
      }),
    },
  })
  vi.stubGlobal('Worker', FakeWorker)
  vi.stubGlobal('WebAssembly', { validate: () => true })
  if (typeof URL.createObjectURL !== 'function') {
    URL.createObjectURL = () => 'blob:test'
  }
  if (typeof URL.revokeObjectURL !== 'function') {
    URL.revokeObjectURL = () => {}
  }
  vi.stubGlobal('AudioContext', class {
    constructor() { this.state = 'running' }
    get audioWorklet() {
      return {
        addModule: async () => {
          if (workletFails) throw new Error('worklet fail')
        },
      }
    }
    createMediaStreamSource() {
      return { connect: () => {} }
    }
    async resume() {}
    async close() {}
  })
  vi.stubGlobal('AudioWorkletNode', class {
    constructor() { this.port = { onmessage: null } }
    disconnect() {}
  })
  loadCachedBuffer.mockImplementation(async (url, opts = {}) => {
    order.push('download')
    opts.onProgress?.({ loaded: 8, total: 8, url })
    return new ArrayBuffer(8)
  })
  return { stop, stream }
}

describe('TinyAsrSession robustness', () => {
  beforeEach(() => {
    loadCachedBuffer.mockReset()
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.resetModules()
  })

  it('requests the microphone before downloading the model', async () => {
    const order = []
    stubMedia(order)
    const { TinyAsrSession } = await import('../tinyasrClient')
    const session = new TinyAsrSession({ onStatus: () => {}, onTranscript: () => {}, onError: () => {} })
    await session.startListening()
    expect(order[0]).toBe('mic')
    expect(order.indexOf('download')).toBeGreaterThan(0)
    expect(order.indexOf('mic')).toBeLessThan(order.indexOf('download'))
    session.dispose()
  })

  it('rejects pending waiters when the worker errors', async () => {
    const { TinyAsrSession } = await import('../tinyasrClient')
    const onError = vi.fn()
    const session = new TinyAsrSession({ onError })
    const waiter = createWaiter(30000)
    session._waiters.ready = waiter
    session._failWaiters(new Error('worker boom'))
    await expect(waiter.promise).rejects.toThrow('worker boom')
    expect(onError).toHaveBeenCalled()
    expect(session._waiters.ready).toBeUndefined()
  })

  it('stops MediaStream tracks if setup fails after getUserMedia', async () => {
    const order = []
    const { stop } = stubMedia(order, { workletFails: true })
    const { openMic } = await import('../tinyasrClient')
    await expect(openMic(() => {})).rejects.toThrow('worklet fail')
    expect(stop).toHaveBeenCalled()
  })

  it('awaits the stopped waiter so stop does not leave an unhandled rejection', async () => {
    const order = []
    stubMedia(order)
    const rejections = []
    const onUnhandled = (ev) => { rejections.push(ev.reason); ev.preventDefault() }
    window.addEventListener('unhandledrejection', onUnhandled)
    const { TinyAsrSession } = await import('../tinyasrClient')
    const session = new TinyAsrSession({ onStatus: () => {}, onTranscript: () => {}, onError: () => {} })
    await session.startListening()
    session.pcm.push(new Float32Array(2000))
    await session.stopListening()
    session._failWaiters(new Error('late worker error'))
    await new Promise(r => setTimeout(r, 20))
    window.removeEventListener('unhandledrejection', onUnhandled)
    expect(rejections).toEqual([])
    session.dispose()
  })
})
