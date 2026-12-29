import { bestCatalogMatch } from './matchCatalog'

export const SCAN_TIMEOUT_MS = 25000
export const SPARE_PARTS_BILL_TYPE = 'spare_parts_bill'

export const SCAN_FAILED =
  'Could not read the bill. The photo is saved — fill the form manually or tap Re-scan.'
export const SCAN_TIMEOUT =
  'Bill scan timed out. The photo is saved — fill the form manually or tap Re-scan.'

function asNumber(value) {
  if (value == null || value === '') return null
  const n = typeof value === 'number' ? value : parseFloat(String(value).replace(/,/g, ''))
  return Number.isFinite(n) ? n : null
}

function asDate(value) {
  if (!value) return ''
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return ''
  const y = d.getFullYear()
  if (y < 2000 || y > 2100) return ''
  return String(value).slice(0, 10)
}

function pickGst(raw, options) {
  const n = asNumber(raw)
  if (n == null) return ''
  const opts = (options || []).map(String)
  const exact = opts.find(o => Number(o) === n)
  if (exact) return exact
  return String(Math.round(n))
}

/**
 * Map extract-receipt spare_parts_bill JSON onto Stock In fields.
 * Never invents a save — caller applies this as a draft the user can edit.
 */
export function applySparePartsBillOcr(extracted, { suppliers = [], parts = [], gstOptions = ['0', '5', '12', '18', '28'] } = {}) {
  const data = extracted && typeof extracted === 'object' ? extracted : {}
  const supplier = bestCatalogMatch(data.supplier_name, suppliers, s => s.name)
  const rawItems = Array.isArray(data.items) ? data.items : []
  const skipItem = (name) => /freight|igst|\bgst\b|round\s*off/i.test(name)
  const lines = rawItems
    .map((item) => {
      const name = item?.name || item?.description || ''
      if (skipItem(name)) return null
      const part = bestCatalogMatch(name, parts, p => [p.name, p.part_number, p.brand].filter(Boolean))
      const qty = asNumber(item?.quantity)
      const rate = asNumber(item?.rate ?? item?.rate_per_unit)
      if (!name && qty == null && rate == null) return null
      return {
        part_id: part?.id || '',
        unmatchedName: part ? '' : String(name || '').trim(),
        quantity: qty != null ? String(qty) : '',
        rate_per_unit: rate != null ? String(rate) : '',
      }
    })
    .filter(Boolean)

  const gstFromItems = rawItems.map(i => asNumber(i?.gst_percent)).find(n => n != null)
  const gst = pickGst(data.gst_percent ?? data.igst_percent ?? gstFromItems, gstOptions)

  return {
    supplier_id: supplier?.id || '',
    supplierMatchedName: supplier?.name || '',
    purchase_date: asDate(data.invoice_date || data.date),
    bill_number: data.invoice_number ? String(data.invoice_number).trim() : '',
    gst_percent: gst,
    freight_amount: asNumber(data.freight_amount) != null ? String(asNumber(data.freight_amount)) : '',
    lines,
  }
}
