import { describe, it, expect } from 'vitest'
import {
  indianMobileDigits,
  validateIndianMobile,
  OWNER_PHONE_REQUIRED,
  OWNER_PHONE_INVALID,
  OWNER_PHONE_DUMMY,
} from '../indianMobile'

describe('indianMobileDigits', () => {
  it('strips spaces, dashes, and +91 / 91 / leading 0', () => {
    expect(indianMobileDigits('8858092006')).toBe('8858092006')
    expect(indianMobileDigits('+91 88580 92006')).toBe('8858092006')
    expect(indianMobileDigits('+91-8858-092006')).toBe('8858092006')
    expect(indianMobileDigits('91 8858092006')).toBe('8858092006')
    expect(indianMobileDigits('08858092006')).toBe('8858092006')
    expect(indianMobileDigits('0 88580 92006')).toBe('8858092006')
  })

  it('leaves leftover digits when the number is the wrong length', () => {
    expect(indianMobileDigits('9999999')).toBe('9999999')
    expect(indianMobileDigits('+91999999999')).toBe('91999999999')
  })
})

describe('validateIndianMobile', () => {
  it('requires a number', () => {
    expect(validateIndianMobile('')).toEqual({ ok: false, message: OWNER_PHONE_REQUIRED })
    expect(validateIndianMobile('   ')).toEqual({ ok: false, message: OWNER_PHONE_REQUIRED })
    expect(validateIndianMobile(null)).toEqual({ ok: false, message: OWNER_PHONE_REQUIRED })
  })

  it('rejects the wrong length', () => {
    expect(validateIndianMobile('9999999').message).toBe(OWNER_PHONE_INVALID)
    expect(validateIndianMobile('885809200').message).toBe(OWNER_PHONE_INVALID)
    expect(validateIndianMobile('88580920061').message).toBe(OWNER_PHONE_INVALID)
    expect(validateIndianMobile('875265423185').message).toBe(OWNER_PHONE_INVALID)
  })

  it('rejects dummy sequences and all-same digits', () => {
    expect(validateIndianMobile('1234567890').message).toBe(OWNER_PHONE_DUMMY)
    expect(validateIndianMobile('+911234567890').message).toBe(OWNER_PHONE_DUMMY)
    expect(validateIndianMobile('9876543210').message).toBe(OWNER_PHONE_DUMMY)
    expect(validateIndianMobile('9999999999').message).toBe(OWNER_PHONE_DUMMY)
    expect(validateIndianMobile('+919999999999').message).toBe(OWNER_PHONE_DUMMY)
    expect(validateIndianMobile('0000000000').message).toBe(OWNER_PHONE_DUMMY)
    expect(validateIndianMobile('6666666666').message).toBe(OWNER_PHONE_DUMMY)
    expect(validateIndianMobile('8901234567').message).toBe(OWNER_PHONE_DUMMY)
    expect(validateIndianMobile('0987654321').message).toBe(OWNER_PHONE_DUMMY)
  })

  it('rejects short repeated blocks', () => {
    expect(validateIndianMobile('1212121212').message).toBe(OWNER_PHONE_DUMMY)
    expect(validateIndianMobile('9898989898').message).toBe(OWNER_PHONE_DUMMY)
    expect(validateIndianMobile('1231231231').message).toBe(OWNER_PHONE_DUMMY)
    expect(validateIndianMobile('1234123412').message).toBe(OWNER_PHONE_DUMMY)
    expect(validateIndianMobile('1234512345').message).toBe(OWNER_PHONE_DUMMY)
  })

  it('rejects numbers that are not Indian mobiles (not 6–9)', () => {
    expect(validateIndianMobile('5123456789').message).toBe(OWNER_PHONE_INVALID)
    expect(validateIndianMobile('1858092006').message).toBe(OWNER_PHONE_INVALID)
  })

  it('accepts plausible real numbers after prefix/format cleanup', () => {
    for (const raw of [
      '8858092006',
      '+91 88580 92006',
      '08858092006',
      '91 8858092006',
      '7355131011',
      '9876543211',
      '9810012345',
      '7001234567',
      '6123456789',
      '9839788886',
    ]) {
      const result = validateIndianMobile(raw)
      expect(result.ok, raw).toBe(true)
      expect(result.e164).toMatch(/^\+91[6-9]\d{9}$/)
    }
  })
})
