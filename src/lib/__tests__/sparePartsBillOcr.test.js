import { describe, it, expect } from 'vitest'
import { applySparePartsBillOcr } from '../sparePartsBillOcr'

const suppliers = [
  { id: 'sup-y', name: 'Yulong Gattuwala' },
  { id: 'sup-r', name: 'Rajesh Electricals' },
]
const parts = [
  { id: 'p-bag', name: 'Dust Bag', part_number: null, brand: 'Yulong' },
  { id: 'p-33120', name: 'Bearing 33120', part_number: '33120', brand: 'SKF' },
  { id: 'p-seal', name: 'Oil Seal', part_number: null, brand: null },
]

describe('applySparePartsBillOcr', () => {
  it('maps supplier, date, invoice, GST, freight, and matched line items', () => {
    const mapped = applySparePartsBillOcr({
      supplier_name: 'YULONG GATTUWALA',
      invoice_number: 'YG/25-26/118',
      invoice_date: '2026-03-12',
      gst_percent: 18,
      freight_amount: 2500,
      items: [
        { name: 'Dust Bag', quantity: 4, rate: 1200 },
        { name: 'Bearing 33120', quantity: 2, rate: 8500 },
        { name: 'Freight on sales', quantity: 1, rate: 2500 },
      ],
    }, { suppliers, parts })

    expect(mapped.supplier_id).toBe('sup-y')
    expect(mapped.purchase_date).toBe('2026-03-12')
    expect(mapped.bill_number).toBe('YG/25-26/118')
    expect(mapped.gst_percent).toBe('18')
    expect(mapped.freight_amount).toBe('2500')
    expect(mapped.lines).toHaveLength(2)
    expect(mapped.lines[0].part_id).toBe('p-bag')
    expect(mapped.lines[0].quantity).toBe('4')
    expect(mapped.lines[1].part_id).toBe('p-33120')
  })

  it('leaves unmatched parts for the user to pick, and ignores empty extracts', () => {
    const mapped = applySparePartsBillOcr({
      supplier_name: 'Unknown Vendor',
      items: [{ name: 'Star Rubber', quantity: 6, rate: 400 }],
    }, { suppliers, parts })
    expect(mapped.supplier_id).toBe('')
    expect(mapped.lines[0].part_id).toBe('')
    expect(mapped.lines[0].unmatchedName).toBe('Star Rubber')
    expect(applySparePartsBillOcr(null, { suppliers, parts }).lines).toEqual([])
  })
})
