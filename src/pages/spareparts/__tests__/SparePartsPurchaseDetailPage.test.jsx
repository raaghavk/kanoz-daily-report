import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

vi.mock('../../../context/AuthContext', () => ({
  useAuth: () => ({ plant: { id: 'p1', name: 'Prayagraj', org_id: 'org1' } }),
}))

vi.mock('../../../lib/supabase', () => {
  const supabase = { from: vi.fn() }
  return { supabase }
})

import { supabase } from '../../../lib/supabase'
import SparePartsPurchaseDetailPage from '../SparePartsPurchaseDetailPage'

function chain(result) {
  const c = {
    select: vi.fn(() => c),
    eq: vi.fn((col, val) => {
      c._eq = col
      c._val = val
      return c
    }),
    in: vi.fn(() => Promise.resolve({ data: [{ id: 'm1', name: 'Hammer Mill' }], error: null })),
    then: (resolve, reject) => Promise.resolve(typeof result === 'function' ? result(c) : result).then(resolve, reject),
  }
  return c
}

const grouped = [
  {
    id: '1',
    bill_group_id: 'g1',
    purchase_date: '2026-12-15',
    quantity: 2,
    rate_per_unit: 1500,
    gst_percent: 18,
    gst_amount: 540,
    grand_total: 3540,
    freight_amount: 300,
    bill_number: 'YG/118',
    bill_image_url: 'https://cdn.example/yulong.pdf',
    purchased_by: 'Amit Singh',
    machine_id: 'm1',
    spare_parts: { name: 'Dust Bag', unit: 'NOS', brand: null, category: null },
    spare_parts_suppliers: { name: 'Yulong Gattuwala' },
  },
  {
    id: '2',
    bill_group_id: 'g1',
    purchase_date: '2026-12-15',
    quantity: 6,
    rate_per_unit: 2500,
    gst_percent: 18,
    gst_amount: 2700,
    grand_total: 17700,
    freight_amount: 300,
    bill_number: 'YG/118',
    purchased_by: 'Amit Singh',
    spare_parts: { name: 'Oil Seal', unit: 'NOS' },
    spare_parts_suppliers: { name: 'Yulong Gattuwala' },
  },
]

describe('SparePartsPurchaseDetailPage', () => {
  beforeEach(() => {
    supabase.from.mockReset()
  })

  it('shows every line, freight, GST, machine, and the bill image for a grouped invoice', async () => {
    supabase.from.mockImplementation((table) => {
      if (table === 'machines') return chain({ data: [{ id: 'm1', name: 'Hammer Mill' }], error: null })
      return chain((c) => {
        if (c._eq === 'bill_group_id' && c._val === 'g1') return { data: grouped, error: null }
        return { data: [], error: null }
      })
    })
    render(
      <MemoryRouter initialEntries={['/spare-parts/purchase-history/g1']}>
        <Routes>
          <Route path="/spare-parts/purchase-history/:id" element={<SparePartsPurchaseDetailPage />} />
        </Routes>
      </MemoryRouter>,
    )
    expect(await screen.findByText('Dust Bag')).toBeInTheDocument()
    expect(screen.getByText('Oil Seal')).toBeInTheDocument()
    expect(screen.getAllByText('Yulong Gattuwala').length).toBeGreaterThan(0)
    expect(screen.getByText('YG/118')).toBeInTheDocument()
    expect(screen.getByText('Amit Singh')).toBeInTheDocument()
    expect(screen.getByText(/Machine: Hammer Mill/)).toBeInTheDocument()
    expect(screen.getByText('Freight')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /view bill pdf/i })).toHaveAttribute('href', 'https://cdn.example/yulong.pdf')
  })
})
