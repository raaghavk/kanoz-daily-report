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
})
