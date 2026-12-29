import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const SRC = resolve('supabase/functions/extract-receipt/index.ts')

describe('extract-receipt spare_parts_bill', () => {
  it('accepts spare_parts_bill and asks Gemini for supplier, invoice, and line items', () => {
    const src = readFileSync(SRC, 'utf8')
    expect(src).toMatch(/spare_parts_bill/)
    expect(src).toMatch(/supplier_name/)
    expect(src).toMatch(/invoice_number/)
    expect(src).toMatch(/items/)
    expect(src).toMatch(/Deno\.env\.get\('GEMINI_API_KEY'\)/)
  })

  it('keeps katta_parchi and diesel_receipt prompts unchanged for regular purchase scanning', () => {
    const src = readFileSync(SRC, 'utf8')
    expect(src).toMatch(/type DocumentType = 'katta_parchi' \| 'diesel_receipt' \| 'spare_parts_bill'/)
    expect(src).toMatch(/weighbridge slips \(kanta parchi/)
    expect(src).toMatch(/fuel-pump diesel receipts/)
    expect(src).toMatch(/vehicle_number/)
    expect(src).toMatch(/litres: diesel volume/)
    expect(src).toMatch(/if \(type !== 'katta_parchi' && type !== 'diesel_receipt' && type !== 'spare_parts_bill'\)/)
  })
})
