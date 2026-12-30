/**
 * TinyASR recognition worker (single-threaded WASM only).
 *
 * Adapted from https://github.com/dkaraush/tinyasr web/index.html
 * (commit c2e03f26442ab2e4b9e14c3919a85eede2f86d84), Apache License 2.0.
 *
 * Modifications: no SharedArrayBuffer / helper threads / tinylid / tinypar;
 * message protocol trimmed for the Kanoz daily-report prototype.
 */

let MEM = null
let x = null
const models = {}
const BEAM = 1
let S = 0
let M = 0
let vad = null

function mem() {
  return new Uint8Array(MEM.buffer)
}

function str(p) {
  if (!p) return null
  const m = mem()
  let e = p
  while (m[e]) e++
  return new TextDecoder().decode(m.slice(p, e))
}

function put(b) {
  const p = x.tinyasr_alloc(b.length)
  mem().set(b, p)
  return [p, b.length]
}

function free(pair) {
  x.tinyasr_dealloc(pair[0], pair[1])
}

function cstr(s) {
  return put(new TextEncoder().encode(s + '\0'))
}

function withPcm(a, f) {
  const p = x.tinyasr_alloc(a.length * 4)
  new Float32Array(MEM.buffer, p, a.length).set(a)
  try {
    return f(p)
  } finally {
    x.tinyasr_dealloc(p, a.length * 4)
  }
}

function instantiate(wasmBytes) {
  const now = () => performance.now() / 1000
  const mod = new WebAssembly.Module(wasmBytes)
  const ex = new WebAssembly.Instance(mod, { env: { now } }).exports
  MEM = ex.memory
  return ex
}

function load(file, buf) {
  if (models[file]) return
  const a = put(new Uint8Array(buf))
  const v = put(vad)
  const err = x.tinyasr_alloc(256)
  const m = x.tinyasr_load(a[0], a[1], v[0], v[1], err, 256)
  free(a)
  free(v)
  const e = str(err)
  x.tinyasr_dealloc(err, 256)
  if (!m) throw new Error(e || 'could not load ' + file)
  models[file] = m
}

function create(make, lang) {
  const l = cstr(lang || '')
  const err = x.tinyasr_alloc(512)
  mem()[err] = 0
  const p = make(l[0], err, 512)
  const e = str(err)
  free(l)
  x.tinyasr_dealloc(err, 512)
  if (!p) throw new Error(e || 'could not start recognition')
  return p
}

function newSession(lang) {
  return create((l, err, n) => x.tinyasr_session_new(M, l, x.tinyasr_clock(), BEAM, 0, err, n), lang)
}

function stop() {
  if (!S) return
  const events = JSON.parse(str(x.tinyasr_session_finish(S)) || '[]')
  x.tinyasr_session_free(S)
  S = 0
  return events
}

self.onmessage = async (ev) => {
  const m = ev.data
  try {
    if (m.type === 'init') {
      vad = new Uint8Array(m.vad)
      x = instantiate(m.wasm)
      self.postMessage({ type: 'ready' })
    } else if (m.type === 'model') {
      const t = performance.now()
      load(m.file, m.buf)
      self.postMessage({ type: 'loaded', file: m.file, ms: performance.now() - t })
    } else if (m.type === 'start') {
      stop()
      M = models[m.file]
      S = newSession(m.lang)
    } else if (m.type === 'audio') {
      if (S) {
        const evs = JSON.parse(str(withPcm(m.x, p => x.tinyasr_session_push(S, p, m.x.length))) || '[]')
        self.postMessage({ type: 'events', ev: evs })
      }
    } else if (m.type === 'stop') {
      const evs = stop() || []
      self.postMessage({ type: 'events', ev: evs })
      self.postMessage({ type: 'stopped' })
    } else if (m.type === 'file') {
      stop()
      const t = performance.now()
      const totalSec = m.x.length / 16000
      const f = create((l, err, n) => x.tinyasr_file_new(models[m.file], l, BEAM, err, n), m.lang)
      const words = []
      const drain = () => {
        for (let r; (r = x.tinyasr_file_next(f));) {
          const chunk = JSON.parse(str(r) || '[]')
          words.push(...chunk)
          self.postMessage({
            type: 'progress',
            done: totalSec > 0 ? Math.min(1, x.tinyasr_file_position(f) / totalSec) : 1,
          })
        }
      }
      for (let off = 0; off < m.x.length; off += 80000) {
        const ch = m.x.subarray(off, Math.min(off + 80000, m.x.length))
        withPcm(ch, p => x.tinyasr_file_push(f, p, ch.length))
        drain()
      }
      x.tinyasr_file_finish(f)
      drain()
      x.tinyasr_file_free(f)
      self.postMessage({
        type: 'filedone',
        words,
        rtf: totalSec > 0 ? (performance.now() - t) / 1000 / totalSec : 0,
      })
    }
  } catch (err) {
    self.postMessage({ type: 'error', text: String(err && err.stack || err) })
  }
}
