import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

vi.mock('../../../context/AuthContext', () => ({
  useAuth: () => ({ plant: { id: 'p1', name: 'Prayagraj' } }),
}))

vi.mock('../../../components/Toast', () => ({
  showToast: vi.fn(),
}))

vi.mock('../../../lib/supabase', () => {
  const supabase = { from: vi.fn() }
  return { supabase }
})

import { supabase } from '../../../lib/supabase'
import PurchaseList from '../PurchaseList'

function chain(result, tracker) {
  const c = {
    select: vi.fn(() => { tracker?.push(['select']); return c }),
    eq: vi.fn((col, val) => { tracker?.push(['eq', col, val]); return c }),
    gte: vi.fn((col, val) => { tracker?.push(['gte', col, val]); return c }),
    lte: vi.fn((col, val) => { tracker?.push(['lte', col, val]); return c }),
    or: vi.fn((val) => { tracker?.push(['or', val]); return c }),
    order: vi.fn(() => { tracker?.push(['order']); return c }),
    limit: vi.fn(() => { tracker?.push(['limit']); return c }),
    then: (resolve, reject) => {
      const resolved = typeof result === 'function' ? result() : result
      return Promise.resolve(resolved).then(resolve, reject)
    },
  }
  return c
}

const augustPurchase = {
  id: 'pur-6353',
  plant_id: 'p1',
  date: '2026-08-12',
  serial_no: '6353',
  quantity_kg: 12000,
  total_amount: 54000,
  payment_status: 'Pending',
  suppliers: { id: 's1', name: 'Ram Traders' },
  raw_material_types: { id: 'rm1', name: 'Bhusa' },
}

describe('PurchaseList serial search', () => {
  let purchaseCalls

  beforeEach(() => {
    purchaseCalls = []
    supabase.from.mockImplementation((table) => {
      if (table === 'raw_material_purchases') {
        return chain(() => ({
          data: purchaseCalls.some(c => c[0] === 'or') ? [augustPurchase] : [],
          error: null,
        }), purchaseCalls)
      }
      return chain({ data: [], error: null })
    })
  })

  function renderList() {
    return render(
      <MemoryRouter initialEntries={['/purchase?tab=month']}>
        <Routes>
          <Route path="/purchase" element={<PurchaseList />} />
        </Routes>
      </MemoryRouter>
    )
  }

  it('keeps the serial box mounted while the list loads and searches all dates', async () => {
    renderList()

    const input = screen.getByRole('searchbox', { name: /search by serial number/i })
    expect(screen.queryByText(/ignore the date range/i)).not.toBeInTheDocument()

    await waitFor(() => {
      expect(purchaseCalls.some(c => c[0] === 'gte')).toBe(true)
    })
    expect(purchaseCalls.some(c => c[0] === 'or')).toBe(false)

    purchaseCalls.length = 0
    fireEvent.change(input, { target: { value: '6353' } })
    expect(screen.getByText(/ignore the date range/i)).toBeInTheDocument()
    expect(screen.getByText(/searching/i)).toBeInTheDocument()
    expect(screen.queryByText(/no purchases found/i)).not.toBeInTheDocument()
    expect(screen.getByRole('searchbox', { name: /search by serial number/i })).toBe(input)

    await act(async () => {
      await new Promise(r => setTimeout(r, 350))
    })

    await waitFor(() => {
      expect(purchaseCalls.some(c => c[0] === 'or' && String(c[1]).includes('6353'))).toBe(true)
    })
    expect(purchaseCalls.some(c => c[0] === 'gte')).toBe(false)
    expect(purchaseCalls.some(c => c[0] === 'lte')).toBe(false)
    expect(purchaseCalls.some(c => c[0] === 'eq' && c[1] === 'is_deleted' && c[2] === false)).toBe(true)
    expect(purchaseCalls.some(c => c[0] === 'eq' && c[1] === 'plant_id' && c[2] === 'p1')).toBe(true)

    expect(screen.getByRole('searchbox', { name: /search by serial number/i })).toBe(input)
    expect(await screen.findByText('Ram Traders')).toBeInTheDocument()
    expect(screen.getByText(/#6353/)).toBeInTheDocument()
  })

  it('does not flash an empty list when switching to All', async () => {
    renderList()
    await waitFor(() => {
      expect(purchaseCalls.some(c => c[0] === 'gte')).toBe(true)
    })
    fireEvent.click(screen.getByRole('button', { name: 'All' }))
    expect(screen.queryByText(/no purchases found/i)).not.toBeInTheDocument()
    await waitFor(() => {
      expect(purchaseCalls.some(c => c[0] === 'gte' && c[2] === '2024-01-01')).toBe(true)
    })
  })
})
