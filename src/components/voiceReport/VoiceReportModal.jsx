import { useEffect, useRef, useState } from 'react'
import { X, Mic, MicOff, Loader2, AlertCircle, CheckCircle } from 'lucide-react'
import { getVoiceSupportError } from '../../lib/voiceReport/support'
import { parseVoiceReport } from '../../lib/voiceReport/parseVoiceReport'
import { createVoiceDraft, applyVoiceDraft } from '../../lib/voiceReport/applyVoicePatch'
import { throttle, formatListenClock, MAX_LISTEN_MS } from '../../lib/voiceReport/sessionUtils'
import { precacheVoiceAppChunks } from '../../lib/voiceReport/voiceAppCache'

function formatProposed(row) {
  const v = row.proposed
  if (v == null) return ''
  if (typeof v !== 'object') return String(v)
  if (row.kind === 'machine-hours') {
    const hrs = v.hours != null ? `${v.hours} h` : ''
    const range = v.from_time && v.to_time ? `${v.from_time}–${v.to_time}` : ''
    const bd = v.breakdown_hrs ? ` breakdown ${v.breakdown_hrs} h` : ''
    return [hrs, range].filter(Boolean).join(' ') + bd
  }
  if (row.kind === 'production') return `${v.quantity} MT`
  if (row.kind === 'diesel') {
    const bits = []
    if (v.used != null) bits.push(`used ${v.used} L`)
    if (v.added != null) bits.push(`added ${v.added} L`)
    if (v.hours != null) bits.push(`${v.hours} h`)
    return bits.join(', ')
  }
  if (row.kind === 'processing') {
    return [v.input_kg != null ? `in ${v.input_kg} kg` : '', v.output_kg != null ? `out ${v.output_kg} kg` : '']
      .filter(Boolean).join(', ') || (v.route_name || '')
  }
  if (row.kind === 'issue') return v.description || ''
  if (row.kind === 'machine-idle') return 'No production'
  return JSON.stringify(v)
}

const overlay = {
  position: 'fixed', inset: 0, zIndex: 1100,
  background: 'rgba(27, 67, 50, 0.55)',
  display: 'flex', alignItems: 'flex-end', justifyContent: 'center',
}
const sheet = {
  width: '100%', maxWidth: 480, maxHeight: '92vh',
  background: '#fefae0', borderRadius: '18px 18px 0 0',
  display: 'flex', flexDirection: 'column',
  boxShadow: '0 -8px 32px rgba(0,0,0,0.18)',
}

export default function VoiceReportModal({ reportData, routes, onApply, onClose }) {
  const [phase, setPhase] = useState('idle')
  const [status, setStatus] = useState(null)
  const [liveText, setLiveText] = useState('')
  const [transcript, setTranscript] = useState('')
  const [draft, setDraft] = useState(null)
  const [errorMsg, setErrorMsg] = useState('')
  const [elapsedMs, setElapsedMs] = useState(0)
  const sessionRef = useRef(null)
  const stopRef = useRef(null)
  const statusThrottle = useRef(null)
  const textThrottle = useRef(null)

  function cancelThrottles() {
    statusThrottle.current?.cancel?.()
    textThrottle.current?.cancel?.()
  }

  useEffect(() => {
    return () => {
      sessionRef.current?.dispose()
      cancelThrottles()
    }
  }, [])

  useEffect(() => {
    if (phase !== 'listening') return undefined
    setElapsedMs(0)
    const t0 = Date.now()
    const id = setInterval(() => setElapsedMs(Date.now() - t0), 250)
    return () => clearInterval(id)
  }, [phase])

  function parseIntoDraft(text) {
    const parsed = parseVoiceReport(text, {
      machines: reportData.machines,
      rawMaterials: reportData.rawMaterials,
      pelletStock: reportData.pelletStock,
      equipment: reportData.diesel,
      diesel: reportData.diesel,
      processRoutes: routes,
    })
    parsed.transcript = text
    return createVoiceDraft(reportData, parsed)
  }

  async function start() {
    const blocked = getVoiceSupportError()
    if (blocked) {
      setErrorMsg(blocked)
      setPhase('error')
      return
    }
    setErrorMsg('')
    setDraft(null)
    setLiveText('')
    setTranscript('')
    try {
      const { TinyAsrSession } = await import('../../lib/voiceReport/tinyasrClient')
      sessionRef.current?.dispose()
      statusThrottle.current?.cancel?.()
      textThrottle.current?.cancel?.()
      statusThrottle.current = throttle((s) => {
        setStatus(s)
        if (s.phase === 'downloading') setPhase('downloading')
        if (s.phase === 'listening') setPhase('listening')
        if (s.phase === 'transcribing') setPhase('transcribing')
        if (s.phase === 'time-limit') stopRef.current?.()
      }, 200)
      textThrottle.current = throttle((text) => setLiveText(text), 200)
      const session = new TinyAsrSession({
        onStatus: (s) => {
          if (s.phase === 'time-limit') {
            stopRef.current?.()
            return
          }
          statusThrottle.current?.(s)
        },
        onTranscript: (text) => textThrottle.current?.(text),
        onError: (err) => {
          cancelThrottles()
          setErrorMsg(err.message || 'Voice error')
          setPhase('error')
        },
      })
      sessionRef.current = session
      await session.startListening()
      precacheVoiceAppChunks(import.meta.url).catch(() => {})
    } catch (err) {
      cancelThrottles()
      setErrorMsg(err.message || 'Could not start voice input. Type the report manually.')
      setPhase('error')
    }
  }

  async function stop() {
    statusThrottle.current?.flush?.()
    textThrottle.current?.flush?.()
    try {
      setPhase('transcribing')
      const text = (await sessionRef.current?.stopListening()) || liveText
      setTranscript(text)
      if (!text.trim()) {
        cancelThrottles()
        setErrorMsg('No speech detected. Try again, or type the report manually.')
        setPhase('error')
        return
      }
      setDraft(parseIntoDraft(text))
      setPhase('review')
    } catch (err) {
      cancelThrottles()
      setErrorMsg(err.message || 'Could not transcribe. Type the report manually.')
      setPhase('error')
    }
  }
  stopRef.current = stop

  function toggleRow(id) {
    setDraft(d => ({
      ...d,
      rows: d.rows.map(r => r.id === id ? { ...r, apply: !r.apply } : r),
    }))
  }

  function editProposed(id, text) {
    setDraft(d => ({
      ...d,
      rows: d.rows.map(r => {
        if (r.id !== id) return r
        if (typeof r.proposed !== 'object' || r.kind === 'issue') {
          if (r.kind === 'issue') return { ...r, proposed: { ...r.proposed, description: text } }
          const num = Number(text)
          return { ...r, proposed: Number.isFinite(num) && text.trim() !== '' && !/^[A-B]$/.test(text) ? num : text }
        }
        return r
      }),
    }))
  }

  function apply() {
    const next = applyVoiceDraft(reportData, draft)
    onApply(next)
    onClose()
  }

  const progressPct = status?.total
    ? Math.min(100, Math.round(100 * (status.loaded || 0) / status.total))
    : (status?.progress != null ? Math.round(100 * status.progress) : 0)

  return (
    <div style={overlay} onClick={e => { if (e.target === e.currentTarget) onClose() }}>
      <div style={sheet} role="dialog" aria-modal="true" aria-label="Hindi voice input">
        <div style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          padding: '14px 16px', background: '#1b4332', borderRadius: '18px 18px 0 0',
        }}>
          <div>
            <div style={{ color: '#fff', fontWeight: 700, fontSize: 15 }}>Hindi voice input</div>
            <div style={{ color: 'rgba(255,255,255,0.55)', fontSize: 11, marginTop: 2 }}>
              On-device · nothing is saved until you submit the report
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            style={{
              width: 36, height: 36, borderRadius: 10, border: 'none',
              background: 'rgba(255,255,255,0.1)', color: '#fff', cursor: 'pointer',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}
          >
            <X size={18} />
          </button>
        </div>

        <div style={{ padding: 16, overflowY: 'auto', flex: 1 }}>
          {phase === 'idle' && (
            <Idle onStart={start} />
          )}

          {phase === 'downloading' && (
            <StatusBlock
              icon={<Loader2 size={36} color="#2d6a4f" style={{ animation: 'spin 1s linear infinite' }} />}
              title={status?.label || 'Downloading speech model…'}
              hint="About 33 MB the first time. Cached on this device after that."
              progress={progressPct}
            />
          )}

          {phase === 'listening' && (
            <div style={{ textAlign: 'center' }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: '#2d6a4f', marginBottom: 8 }}>Listening… tap to stop</div>
              <div aria-live="polite" style={{ fontSize: 12, fontWeight: 600, color: '#8a8d7a', marginBottom: 12, fontVariantNumeric: 'tabular-nums' }}>
                {formatListenClock(elapsedMs, MAX_LISTEN_MS)}
              </div>
              <button
                type="button"
                onClick={stop}
                aria-label="Stop listening"
                style={{
                  width: 88, height: 88, borderRadius: '50%', border: '3px solid #e63946',
                  background: '#d62828', color: '#fff', cursor: 'pointer',
                  display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                  animation: 'kanozVoicePulse 1.5s infinite',
                }}
              >
                <MicOff size={36} />
              </button>
              <div style={{
                marginTop: 16, minHeight: 64, padding: 12, borderRadius: 12,
                background: '#fff', border: '1.5px solid #e5ddd0',
                fontSize: 14, color: '#2c2c2c', textAlign: 'left', lineHeight: 1.5,
              }}>
                {liveText || <span style={{ color: '#8a8d7a' }}>Speak the shift report in Hindi…</span>}
              </div>
            </div>
          )}

          {phase === 'transcribing' && (
            <StatusBlock
              icon={<Loader2 size={36} color="#2d6a4f" style={{ animation: 'spin 1s linear infinite' }} />}
              title={status?.label || 'Transcribing…'}
              hint={liveText}
              progress={progressPct}
            />
          )}

          {phase === 'review' && draft && (
            <Review
              draft={draft}
              transcript={transcript}
              onTranscript={setTranscript}
              onReparse={() => setDraft(parseIntoDraft(transcript))}
              onToggle={toggleRow}
              onEdit={editProposed}
              onRetry={() => { setPhase('idle'); setDraft(null) }}
              onApply={apply}
            />
          )}

          {phase === 'error' && (
            <div style={{ textAlign: 'center' }}>
              <AlertCircle size={40} color="#d32f2f" />
              <p role="alert" style={{ fontSize: 13, color: '#2c2c2c', margin: '12px 0 8px', lineHeight: 1.5 }}>{errorMsg}</p>
              <p style={{ fontSize: 12, color: '#8a8d7a', margin: '0 0 16px' }}>
                You can keep typing the report manually — nothing was changed.
              </p>
              <button
                type="button"
                onClick={() => { setPhase('idle'); setErrorMsg('') }}
                style={primaryBtn}
              >
                Try again
              </button>
              <button type="button" onClick={onClose} style={{ ...ghostBtn, marginTop: 8 }}>
                Type manually
              </button>
            </div>
          )}
        </div>
      </div>
      <style>{`
        @keyframes kanozVoicePulse {
          0%, 100% { transform: scale(1); box-shadow: 0 0 0 0 rgba(214,40,40,0.35); }
          50% { transform: scale(1.04); box-shadow: 0 0 0 10px rgba(214,40,40,0); }
        }
        @keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
      `}</style>
    </div>
  )
}

function Idle({ onStart }) {
  return (
    <div style={{ textAlign: 'center' }}>
      <p style={{ fontSize: 13, color: '#595c4a', margin: '0 0 16px', lineHeight: 1.5 }}>
        Speak the shift report in Hindi. Plant words and numbers in English are fine
        (husk, mill, 12.5 ton). Review the filled fields before they go into the form.
      </p>
      <button
        type="button"
        onClick={onStart}
        aria-label="Start listening"
        style={{
          width: 88, height: 88, borderRadius: '50%', border: '3px solid #40916c',
          background: '#2d6a4f', color: '#fff', cursor: 'pointer',
          display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
        }}
      >
        <Mic size={36} />
      </button>
      <div style={{ fontSize: 13, fontWeight: 700, color: '#2c2c2c', marginTop: 12 }}>Tap to speak</div>
      <div style={{ fontSize: 11, color: '#8a8d7a', marginTop: 8, lineHeight: 1.5 }}>
        First use downloads ~33 MB to this phone. Later uses are offline.
      </div>
    </div>
  )
}

function StatusBlock({ icon, title, hint, progress }) {
  return (
    <div style={{ textAlign: 'center' }}>
      <div style={{ marginBottom: 12 }}>{icon}</div>
      <div style={{ fontSize: 14, fontWeight: 700, color: '#2c2c2c' }}>{title}</div>
      {hint ? <div style={{ fontSize: 12, color: '#8a8d7a', marginTop: 8, lineHeight: 1.4 }}>{hint}</div> : null}
      <div style={{
        marginTop: 16, height: 8, borderRadius: 8, background: '#e5ddd0', overflow: 'hidden',
      }}>
        <div style={{
          width: `${progress || 0}%`, height: '100%', background: '#2d6a4f',
          transition: 'width 0.2s',
        }} />
      </div>
    </div>
  )
}

function Review({ draft, transcript, onTranscript, onReparse, onToggle, onEdit, onRetry, onApply }) {
  const groups = []
  for (const row of draft.rows) {
    const g = groups.find(x => x.name === row.group)
    if (g) g.rows.push(row)
    else groups.push({ name: row.group, rows: [row] })
  }
  const applying = draft.rows.filter(r => r.apply).length
  const conflicts = draft.rows.filter(r => r.conflict).length

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
        <CheckCircle size={18} color="#2d6a4f" />
        <span style={{ fontSize: 13, fontWeight: 700, color: '#2d6a4f' }}>
          {applying} field{applying === 1 ? '' : 's'} ready to fill
        </span>
      </div>
      {conflicts > 0 && (
        <div style={{
          background: '#fef3c7', border: '1.5px solid #f59e0b', borderRadius: 12,
          padding: 10, fontSize: 12, color: '#92400e', marginBottom: 12,
        }}>
          {conflicts} field{conflicts === 1 ? '' : 's'} already have a value you typed.
          Tick “Replace” only if you want voice to overwrite them.
        </div>
      )}
      {!draft.rows.length && (
        <div style={{ fontSize: 13, color: '#595c4a', marginBottom: 12 }}>
          Nothing matched the form. Edit the transcript and re-parse, or type the fields manually.
        </div>
      )}

      {groups.map(g => (
        <div key={g.name} style={{ marginBottom: 12 }}>
          <div style={{ fontSize: 10, fontWeight: 700, color: '#8a8d7a', letterSpacing: 0.5, marginBottom: 6 }}>
            {g.name.toUpperCase()}
          </div>
          {g.rows.map(row => (
            <div key={row.id} style={{
              background: '#fff', border: '1.5px solid #e5ddd0', borderRadius: 12,
              padding: 12, marginBottom: 8,
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600, color: '#2c2c2c' }}>
                  <input type="checkbox" checked={!!row.apply} onChange={() => onToggle(row.id)} />
                  {row.label}
                </label>
                {row.conflict && (
                  <span style={{ fontSize: 10, fontWeight: 700, color: '#b45309', background: '#fef3c7', borderRadius: 8, padding: '2px 8px' }}>
                    Replace
                  </span>
                )}
              </div>
              {row.conflict && (
                <div style={{ fontSize: 11, color: '#8a8d7a', marginTop: 4 }}>
                  Already typed: {String(row.current)}
                </div>
              )}
              {(typeof row.proposed !== 'object' || row.kind === 'issue' || typeof row.proposed === 'number' || row.id === 'shift') ? (
                <input
                  value={row.kind === 'issue' ? (row.proposed.description || '') : String(row.proposed ?? '')}
                  onChange={e => onEdit(row.id, e.target.value)}
                  style={{
                    width: '100%', marginTop: 8, padding: '8px 10px', borderRadius: 8,
                    border: '1.5px solid #e5ddd0', fontSize: 13, boxSizing: 'border-box',
                  }}
                />
              ) : (
                <div style={{ fontSize: 13, color: '#2d6a4f', marginTop: 6, fontWeight: 600 }}>
                  {formatProposed(row)}
                </div>
              )}
            </div>
          ))}
        </div>
      ))}

      <div style={{ marginTop: 8 }}>
        <div style={{ fontSize: 10, fontWeight: 700, color: '#8a8d7a', letterSpacing: 0.5, marginBottom: 6 }}>
          RAW TRANSCRIPT
        </div>
        <textarea
          value={transcript}
          onChange={e => onTranscript(e.target.value)}
          rows={4}
          style={{
            width: '100%', padding: 10, borderRadius: 12, border: '1.5px solid #e5ddd0',
            fontSize: 13, boxSizing: 'border-box', resize: 'vertical',
          }}
        />
        <button type="button" onClick={onReparse} style={{ ...ghostBtn, marginTop: 8 }}>
          Re-parse transcript
        </button>
      </div>

      <div style={{ display: 'flex', gap: 10, marginTop: 16 }}>
        <button type="button" onClick={onRetry} style={{ ...ghostBtn, flex: 1 }}>Try again</button>
        <button
          type="button"
          onClick={onApply}
          disabled={!applying}
          style={{ ...primaryBtn, flex: 2, opacity: applying ? 1 : 0.5 }}
        >
          Fill form
        </button>
      </div>
      <p style={{ fontSize: 11, color: '#8a8d7a', margin: '10px 0 0', textAlign: 'center' }}>
        This only fills the wizard. Submit the report as usual to save.
      </p>
    </div>
  )
}

const primaryBtn = {
  width: '100%', padding: '12px 0', borderRadius: 12, border: 'none',
  background: '#2d6a4f', color: '#fff', fontSize: 14, fontWeight: 700, cursor: 'pointer',
}
const ghostBtn = {
  width: '100%', padding: '12px 0', borderRadius: 12, border: '1.5px solid #e5ddd0',
  background: '#fff', color: '#2c2c2c', fontSize: 13, fontWeight: 600, cursor: 'pointer',
}
