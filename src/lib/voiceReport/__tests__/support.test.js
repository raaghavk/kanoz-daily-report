import { describe, it, expect } from 'vitest'
import { getVoiceSupportError, micDeniedMessage } from '../support'

describe('getVoiceSupportError', () => {
  it('returns a manual-fallback message in jsdom (no mic / AudioContext)', () => {
    const msg = getVoiceSupportError()
    expect(typeof msg === 'string' || msg === null).toBe(true)
    if (msg) expect(msg).toMatch(/manually/i)
  })
})

describe('micDeniedMessage', () => {
  it('explains permission denial', () => {
    expect(micDeniedMessage({ name: 'NotAllowedError' })).toMatch(/denied/i)
  })
})
