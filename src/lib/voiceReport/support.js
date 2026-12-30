/** Capability check — no WASM / model I/O. Call before downloading anything. */
export function getVoiceSupportError() {
  if (typeof window === 'undefined') {
    return 'Voice input is not available in this environment. Type the report manually.'
  }
  if (!window.isSecureContext) {
    return 'Voice input needs HTTPS (or localhost). Type the report manually instead.'
  }
  if (typeof WebAssembly !== 'object') {
    return 'This browser cannot run the on-device speech engine. Type the report manually.'
  }
  if (typeof Worker !== 'function') {
    return 'This browser does not support Web Workers. Type the report manually.'
  }
  const AC = window.AudioContext || window.webkitAudioContext
  if (!AC) {
    return 'This browser cannot capture microphone audio. Type the report manually.'
  }
  if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
    return 'Microphone access is not available in this browser. Type the report manually.'
  }
  if (typeof DecompressionStream !== 'function') {
    return 'This browser cannot decompress the speech model. Type the report manually.'
  }
  return null
}

export function micDeniedMessage(err) {
  const name = err?.name || ''
  const msg = String(err?.message || err || '')
  if (name === 'NotAllowedError' || /permission|denied|notallowed/i.test(msg)) {
    return 'Microphone access denied. Allow the mic in browser settings, or type the report manually.'
  }
  if (name === 'NotFoundError' || /not found|no audio/i.test(msg)) {
    return 'No microphone found. Plug one in, or type the report manually.'
  }
  if (name === 'NotReadableError') {
    return 'The microphone is busy in another app. Close it, or type the report manually.'
  }
  return `Could not open the microphone (${name || msg || 'unknown error'}). Type the report manually.`
}
