import { normalizePurchaseSerial } from './purchaseSerial'

/** Strip PostgREST `.or()` separators so a typed serial cannot split the filter. */
export function sanitizeSerialFilterValue(raw) {
  return String(raw || '').replace(/[,()*]/g, '').trim()
}

export function escapeIlikePattern(value) {
  return String(value).replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_')
}

/**
 * PostgREST `or()` clause that matches a typed serial, including leading-zero
 * variants (06353 vs 6353). Empty / whitespace-only input returns null.
 */
export function serialOrFilter(raw) {
  const trimmed = sanitizeSerialFilterValue(raw)
  if (!trimmed) return null
  const canonical = normalizePurchaseSerial(trimmed)
  const pattern = escapeIlikePattern(trimmed)
  const parts = [`serial_no.ilike.%${pattern}%`]
  if (canonical && canonical !== trimmed) {
    parts.push(`serial_no.eq.${canonical}`)
  }
  return parts.join(',')
}

/**
 * When a serial is entered, skip date bounds so a mis-dated row is still found.
 * Otherwise apply the list's start/end dates.
 */
export function applyListDateOrSerialFilter(query, { serial, dateStart, dateEnd } = {}) {
  const orFilter = serialOrFilter(serial)
  if (orFilter) return query.or(orFilter)
  if (dateStart) query = query.gte('date', dateStart)
  if (dateEnd) query = query.lte('date', dateEnd)
  return query
}

export function serialSearchActive(raw) {
  return Boolean(sanitizeSerialFilterValue(raw))
}
