/** Required / dummy checks for an Indian mobile (vehicle owner, etc.). */

export const OWNER_PHONE_REQUIRED = 'Vehicle owner phone is required'
export const OWNER_PHONE_INVALID = 'Enter a valid 10-digit Indian mobile number'
export const OWNER_PHONE_DUMMY =
  'That looks like a dummy number. Enter the vehicle owner’s real 10-digit mobile.'

/**
 * Strip formatting and common India prefixes (+91, 91, leading 0).
 * Returns remaining digits (may not be length 10).
 */
export function indianMobileDigits(raw) {
  let digits = String(raw || '').replace(/\D/g, '')
  if (digits.startsWith('91') && digits.length === 12) digits = digits.slice(2)
  else if (digits.startsWith('0') && digits.length === 11) digits = digits.slice(1)
  return digits
}

function isSequential(digits, step) {
  if (digits.length < 2) return false
  // Wrap 9→0 / 0→9 so keyboard runs like 1234567890 are dummy, not "invalid start digit".
  for (let i = 1; i < digits.length; i++) {
    const expected = (Number(digits[i - 1]) + step + 10) % 10
    if (Number(digits[i]) !== expected) return false
  }
  return true
}

function isRepeatedBlock(digits) {
  const n = digits.length
  for (let size = 1; size <= 5; size++) {
    const unit = digits.slice(0, size)
    if (!unit) continue
    const tiled = unit.repeat(Math.ceil(n / size)).slice(0, n)
    if (tiled === digits && n >= size * 2) return true
  }
  return false
}

export function isDummyIndianMobile(digits) {
  if (!digits) return false
  if (isSequential(digits, 1) || isSequential(digits, -1)) return true
  if (isRepeatedBlock(digits)) return true
  return false
}

/**
 * @returns {{ ok: true, digits: string, e164: string } | { ok: false, message: string }}
 */
export function validateIndianMobile(raw) {
  const trimmed = String(raw || '').trim()
  if (!trimmed) return { ok: false, message: OWNER_PHONE_REQUIRED }

  const digits = indianMobileDigits(trimmed)
  if (digits.length !== 10) return { ok: false, message: OWNER_PHONE_INVALID }
  if (isDummyIndianMobile(digits)) return { ok: false, message: OWNER_PHONE_DUMMY }
  if (!/^[6-9]/.test(digits)) return { ok: false, message: OWNER_PHONE_INVALID }
  return { ok: true, digits, e164: `+91${digits}` }
}
