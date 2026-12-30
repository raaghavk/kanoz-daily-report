import { describe, it, expect } from 'vitest'
import { parseNumberRun } from '../hindiNumbers'
import { parseHindiNumber } from '../parseVoiceReport'

function n(text) {
  return parseHindiNumber(text)
}

describe('parseHindiNumber', () => {
  it('parses digits', () => {
    expect(n('12.5')).toBe(12.5)
    expect(n('50')).toBe(50)
  })

  it('parses common Hindi number words', () => {
    expect(n('पचास')).toBe(50)
    expect(n('बारह')).toBe(12)
    expect(n('दो')).toBe(2)
    expect(n('अस्सी')).toBe(80)
  })

  it('parses साढ़े as +0.5', () => {
    expect(n('साढ़े बारह')).toBe(12.5)
    expect(n('साढ़े तीन')).toBe(3.5)
  })

  it('parses डेढ़ and ढाई', () => {
    expect(n('डेढ़')).toBe(1.5)
    expect(n('ढाई')).toBe(2.5)
  })

  it('parses thousands', () => {
    expect(n('चार हजार पांच सौ')).toBe(4500)
    expect(n('दो सौ')).toBe(200)
  })

  it('parses दशमलव decimals', () => {
    expect(n('बारह दशमलव पांच')).toBe(12.5)
  })

  it('parses romanized Hinglish', () => {
    expect(n('pachas')).toBe(50)
    expect(n('barah')).toBe(12)
  })

  it('returns null for empty / non-numeric', () => {
    expect(n('')).toBe(null)
    expect(n('हैमर मिल')).toBe(null)
  })

  it('parseNumberRun consumes the run', () => {
    const tokens = ['साढ़े', 'बारह', 'घंटे']
    const r = parseNumberRun(tokens, 0)
    expect(r.value).toBe(12.5)
    expect(r.tokensConsumed).toBe(2)
  })
})
