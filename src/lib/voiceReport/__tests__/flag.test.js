import { describe, it, expect, afterEach } from 'vitest'
import { isVoiceReportEnabled, VOICE_REPORT_STORAGE_KEY } from '../flag'

describe('isVoiceReportEnabled', () => {
  afterEach(() => {
    localStorage.removeItem(VOICE_REPORT_STORAGE_KEY)
  })

  it('is off by default', () => {
    expect(isVoiceReportEnabled()).toBe(false)
  })

  it('turns on with localStorage kanoz_voice_report=1', () => {
    localStorage.setItem(VOICE_REPORT_STORAGE_KEY, '1')
    expect(isVoiceReportEnabled()).toBe(true)
  })

  it('ignores other localStorage values', () => {
    localStorage.setItem(VOICE_REPORT_STORAGE_KEY, 'true')
    expect(isVoiceReportEnabled()).toBe(false)
  })
})
