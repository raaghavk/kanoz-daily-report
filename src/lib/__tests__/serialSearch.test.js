import { describe, it, expect } from 'vitest'
import {
  sanitizeSerialFilterValue,
  escapeIlikePattern,
  serialOrFilter,
  applyListDateOrSerialFilter,
  serialSearchActive,
} from '../serialSearch'

function mockQuery() {
  const q = {
    calls: [],
    or(v) { q.calls.push(['or', v]); return q },
    gte(col, v) { q.calls.push(['gte', col, v]); return q },
    lte(col, v) { q.calls.push(['lte', col, v]); return q },
  }
  return q
}

describe('serialSearch', () => {
  it('treats whitespace as inactive', () => {
    expect(serialSearchActive('')).toBe(false)
    expect(serialSearchActive('   ')).toBe(false)
    expect(serialSearchActive('6353')).toBe(true)
    expect(serialSearchActive(' 06353 ')).toBe(true)
  })

  it('strips PostgREST or() separators from the typed value', () => {
    expect(sanitizeSerialFilterValue('63,53')).toBe('6353')
    expect(sanitizeSerialFilterValue('63(53)')).toBe('6353')
  })

  it('escapes ilike wildcards', () => {
    expect(escapeIlikePattern('63%53')).toBe('63\\%53')
    expect(escapeIlikePattern('63_53')).toBe('63\\_53')
  })

  it('matches typed serial and canonical form without leading zeros', () => {
    expect(serialOrFilter('6353')).toBe('serial_no.ilike.%6353%')
    expect(serialOrFilter('06353')).toBe('serial_no.ilike.%06353%,serial_no.eq.6353')
    expect(serialOrFilter('  6353  ')).toBe('serial_no.ilike.%6353%')
    expect(serialOrFilter('')).toBeNull()
  })

  it('skips date bounds while a serial is entered', () => {
    const q = mockQuery()
    applyListDateOrSerialFilter(q, {
      serial: '6353',
      dateStart: '2026-12-01',
      dateEnd: '2026-12-09',
    })
    expect(q.calls).toEqual([['or', 'serial_no.ilike.%6353%']])
  })

  it('applies date bounds when the serial box is empty', () => {
    const q = mockQuery()
    applyListDateOrSerialFilter(q, {
      serial: '',
      dateStart: '2026-12-01',
      dateEnd: '2026-12-09',
    })
    expect(q.calls).toEqual([
      ['gte', 'date', '2026-12-01'],
      ['lte', 'date', '2026-12-09'],
    ])
  })

  it('still finds a leading-zero typing of a canonical stored serial', () => {
    const q = mockQuery()
    applyListDateOrSerialFilter(q, {
      serial: '06353',
      dateStart: '2026-12-01',
      dateEnd: '2026-12-09',
    })
    expect(q.calls).toEqual([['or', 'serial_no.ilike.%06353%,serial_no.eq.6353']])
  })
})
