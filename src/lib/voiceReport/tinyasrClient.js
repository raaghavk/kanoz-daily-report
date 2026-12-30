/**
 * On-device TinyASR client. Lazy: nothing is fetched until startSession().
 * Single-threaded WASM only — never requests COOP/COEP isolation.
 */
import { loadCachedBuffer } from './modelCache'
import {
  MODEL_URL, VAD_URL, MODEL_FILE, MODEL_LANG,
  MODEL_BYTES_HINT, VAD_BYTES_HINT,
  WASM_URL, WASM_RELAXED_URL,
} from './models'
import { getVoiceSupportError, micDeniedMessage } from './support'

function wordsToText(words) {
  if (!Array.isArray(words)) return ''
  let out = ''
  words.forEach((w, i) => {
    const t = w?.text
    if (t == null || t === '\n' || t === '\n\n') {
      if (t === '\n\n') out += '\n'
      else if (t === '\n') out += ' '
      return
    }
    out += (i && !w.join ? ' ' : '') + t
  })
  return out.replace(/\s+/g, ' ').trim()
}

async function pickWasm(onProgress) {
  try {
    const buf = await loadCachedBuffer(WASM_RELAXED_URL, { bytesHint: 881201, onProgress })
    if (WebAssembly.validate(new Uint8Array(buf))) return buf
  } catch {
    /* relaxed SIMD not available */
  }
  return loadCachedBuffer(WASM_URL, { bytesHint: 885977, onProgress })
}

const WORKLET_SRC = `class P extends AudioWorkletProcessor{
constructor(){super();this.r=sampleRate/16000;this.t=0;this.p=0;this.q=0;this.o=[]}
process(i){const c=i[0][0];if(!c)return true;const r=this.r,n=c.length,x=new Float32Array(n);
for(let j=0;j<n;j++){const a=j>0?c[j-1]:this.p,b=c[j],d=j+1<n?c[j+1]:c[j];x[j]=r>=2?(a+b+d)/3:b}
let t=this.t;while(t<n-1){const k=Math.floor(t),f=t-k,a=k<0?this.q:x[k];this.o.push(a+(x[k+1]-a)*f);t+=r}
this.t=t-n;this.p=c[n-1];this.q=x[n-1];
if(this.o.length>=640){const o=Float32Array.from(this.o);this.o=[];this.port.postMessage(o,[o.buffer])}return true}}
registerProcessor("kanoz-tinyasr-resample",P)`

async function openMic(onChunk) {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 },
  })
  const AC = window.AudioContext || window.webkitAudioContext
  const ctx = new AC()
  const blob = URL.createObjectURL(new Blob([WORKLET_SRC], { type: 'text/javascript' }))
  try {
    await ctx.audioWorklet.addModule(blob)
  } finally {
    URL.revokeObjectURL(blob)
  }
  const src = ctx.createMediaStreamSource(stream)
  const node = new AudioWorkletNode(ctx, 'kanoz-tinyasr-resample')
  node.port.onmessage = (ev) => onChunk(ev.data)
  src.connect(node)
  if (ctx.state === 'suspended') await ctx.resume()
  return { stream, ctx, node }
}

function closeMic(mic) {
  try { mic?.node?.disconnect() } catch { /* already closed */ }
  try { mic?.stream?.getTracks().forEach(t => t.stop()) } catch { /* */ }
  try { mic?.ctx?.close() } catch { /* */ }
}

export class TinyAsrSession {
  constructor({ onStatus, onTranscript, onError } = {}) {
    this.onStatus = onStatus || (() => {})
    this.onTranscript = onTranscript || (() => {})
    this.onError = onError || (() => {})
    this.worker = null
    this.mic = null
    this.pcm = []
    this.partial = ''
    this.committed = ''
    this.ready = false
    this.modelLoaded = false
    this._waiters = {}
  }

  _emitText() {
    const text = (this.committed + (this.partial ? ' ' + this.partial : '')).trim()
    this.onTranscript(text, { committed: this.committed, partial: this.partial })
  }

  _applyEvents(evs) {
    for (const e of evs || []) {
      if (e.type === 'commit') {
        const t = wordsToText(e.words)
        this.committed = (this.committed + ' ' + t).trim()
        this.partial = ''
      } else if (e.type === 'replace') {
        this.committed = wordsToText(e.words)
        this.partial = ''
      } else if (e.type === 'partial') {
        this.partial = [wordsToText(e.open), wordsToText(e.tail)].filter(Boolean).join(' ')
      }
    }
    this._emitText()
  }

  async _ensureEngine() {
    if (this.ready && this.modelLoaded) return
    const support = getVoiceSupportError()
    if (support) throw new Error(support)

    this.onStatus({ phase: 'downloading', label: 'Downloading speech engine…', loaded: 0, total: 1 })

    const progress = ({ loaded, total, url, cached }) => {
      const name = String(url || '').includes('hi-mr-ur') ? 'Hindi model'
        : String(url || '').includes('silero') ? 'VAD'
          : 'Engine'
      this.onStatus({
        phase: 'downloading',
        label: cached ? `${name} cached` : `Downloading ${name}…`,
        loaded,
        total: total || loaded,
        cached: !!cached,
      })
    }

    const [wasm, vad, model] = await Promise.all([
      pickWasm(progress),
      loadCachedBuffer(VAD_URL, { bytesHint: VAD_BYTES_HINT, onProgress: progress }),
      loadCachedBuffer(MODEL_URL, { bytesHint: MODEL_BYTES_HINT, onProgress: progress }),
    ])

    this.onStatus({ phase: 'downloading', label: 'Loading speech model…', loaded: 1, total: 1 })

    this.worker = new Worker(new URL('./tinyasr.worker.js', import.meta.url), { type: 'module' })
    this.worker.onerror = (e) => {
      this.onError(new Error(e.message || 'Speech worker failed'))
    }
    this.worker.onmessage = (ev) => {
      const m = ev.data
      if (m.type === 'ready') this._waiters.ready?.()
      else if (m.type === 'loaded') this._waiters.loaded?.()
      else if (m.type === 'events') this._applyEvents(m.ev)
      else if (m.type === 'stopped') this._waiters.stopped?.()
      else if (m.type === 'progress') {
        this.onStatus({ phase: 'transcribing', label: `Transcribing… ${Math.round(100 * m.done)}%`, progress: m.done })
      } else if (m.type === 'filedone') {
        this._waiters.filedone?.(m)
      } else if (m.type === 'error') {
        this.onError(new Error(m.text || 'Speech engine error'))
      }
    }

    const wait = (key) => new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('Speech engine timed out')), 120000)
      this._waiters[key] = () => { clearTimeout(t); resolve() }
    })

    const wasmBuf = wasm instanceof ArrayBuffer ? wasm : wasm.buffer
    const vadU8 = vad instanceof Uint8Array ? vad : new Uint8Array(vad)
    this.worker.postMessage({ type: 'init', wasm: wasmBuf, vad: vadU8 }, [wasmBuf, vadU8.buffer])
    await wait('ready')
    this.ready = true

    const modelBuf = model instanceof ArrayBuffer ? model : (model.buffer || model)
    this.worker.postMessage({ type: 'model', file: MODEL_FILE, buf: modelBuf }, [modelBuf])
    await wait('loaded')
    this.modelLoaded = true
  }

  async startListening() {
    try {
      await this._ensureEngine()
      this.pcm = []
      this.partial = ''
      this.committed = ''
      this._emitText()
      this.worker.postMessage({ type: 'start', file: MODEL_FILE, lang: MODEL_LANG })
      this.onStatus({ phase: 'listening', label: 'Listening… tap to stop' })
      this.mic = await openMic((chunk) => {
        this.pcm.push(chunk.slice())
        this.worker.postMessage({ type: 'audio', x: chunk }, [chunk.buffer])
      })
    } catch (err) {
      closeMic(this.mic)
      this.mic = null
      const msg = /getUserMedia|NotAllowed|NotFound|NotReadable|microphone/i.test(String(err?.name) + err?.message)
        ? micDeniedMessage(err)
        : (err?.message || String(err))
      const wrapped = new Error(msg)
      this.onError(wrapped)
      throw wrapped
    }
  }

  async stopListening() {
    closeMic(this.mic)
    this.mic = null
    this.onStatus({ phase: 'transcribing', label: 'Transcribing…', progress: 0 })
    const n = this.pcm.reduce((a, c) => a + c.length, 0)
    const x = new Float32Array(n)
    let k = 0
    for (const c of this.pcm) { x.set(c, k); k += c.length }

    const filePromise = new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('Transcription timed out')), 180000)
      this._waiters.filedone = (m) => { clearTimeout(t); resolve(m) }
      this._waiters.stopped = () => {}
    })
    this.worker.postMessage({ type: 'stop' })
    if (n > 1600) {
      this.worker.postMessage({ type: 'file', file: MODEL_FILE, lang: MODEL_LANG, x }, [x.buffer])
      const done = await filePromise
      const text = wordsToText(done.words) || this.committed
      this.committed = text
      this.partial = ''
      this._emitText()
      this.onStatus({ phase: 'done', label: 'Done' })
      return text
    }
    this.onStatus({ phase: 'done', label: 'Done' })
    return this.committed
  }

  dispose() {
    closeMic(this.mic)
    this.mic = null
    try { this.worker?.terminate() } catch { /* */ }
    this.worker = null
    this.ready = false
    this.modelLoaded = false
  }
}

export { wordsToText }
