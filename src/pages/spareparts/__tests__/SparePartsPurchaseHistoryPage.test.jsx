import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

vi.mock('../../../context/AuthContext', () => ({
  useAuth: () => ({ plant: { id: 'p1', name: 'Prayagraj', org_id: 'org1' } }),
}))

vi.mock('../../../lib/supabase', () => {
  const supabase = { from: vi.fn() }
  return { supabase }
})

import { supabase } from '../../../lib/supabase'
import SparePartsPurchaseHistoryPage from '../SparePartsPurchaseHistoryPage'
import SparePartsPurchaseDetailPage from '../SparePartsPurchaseDetailPage'

function chain(result) {
  const c = {
    select: vi.fn(() => c),
    eq: vi.fn(() => c),
    gte: vi.fn(() => c),
    lte: vi.fn(() => c),
    in: vi.fn(() => Promise.resolve(result)),
    order: vi.fn(() => c),
    maybeSingle: vi.fn(() => Promise.resolve(result)),
    then: (resolve, reject) => Promise.resolve(result).then(resolve, reject),
  }
  return c
}

const bearing = {
  id: 'pur-1',
  purchase_date: '2026-12-29',
  quantity: 10,
  rate_per_unit: 847.46,
  total_amount: 847.46,
  gst_percent: 18,
  gst_amount: 152.54,
  grand_total: 1000,
  bill_number: null,
  bill_image_url: 'https://cdn.example/bill.jpg',
  bill_group_id: null,
  freight_amount: 0,
  purchased_by: 'Amit Singh',
  spare_parts: { name: 'Bearing', unit: 'pcs', brand: 'Arb', category: 'Bearing' },
  spare_parts_suppliers: { name: 'Yulong Gattuwala' },
}

describe('SparePartsPurchaseHistoryPage tap to detail', () => {
  beforeEach(() => {
    supabase.from.mockReset()
    supabase.from.mockImplementation((table) => {
      if (table === 'spare_parts_purchases') return chain({ data: [bearing], error: null })
      return chain({ data: [], error: null })
    })
  })

  it('opens the bill detail when the purchase row is tapped', async () => {
    render(
      <MemoryRouter initialEntries={['/spare-parts/purchase-history']}>
        <Routes>
          <Route path="/spare-parts/purchase-history" element={<SparePartsPurchaseHistoryPage />} />
          <Route path="/spare-parts/purchase-history/:id" element={<SparePartsPurchaseDetailPage />} />
        </Routes>
      </MemoryRouter>,
    )
    expect(await screen.findByText('Bearing')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /open bearing bill/i }))
    expect(await screen.findByRole('link', { name: /view bill image/i })).toBeInTheDocument()
    expect(screen.getAllByText('Yulong Gattuwala').length).toBeGreaterThan(0)
    expect(screen.getByText('Amit Singh')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /view bill image/i })).toHaveAttribute('href', 'https://cdn.example/bill.jpg')
    expect(screen.getByText(/view-only/i)).toBeInTheDocument()
  })
})
