/** Build-time env OR per-device localStorage. Default OFF. */
export const VOICE_REPORT_STORAGE_KEY = 'kanoz_voice_report'

export function isVoiceReportEnabled() {
  if (import.meta.env.VITE_VOICE_REPORT === 'true') return true
  try {
    return localStorage.getItem(VOICE_REPORT_STORAGE_KEY) === '1'
  } catch {
    return false
  }
}
