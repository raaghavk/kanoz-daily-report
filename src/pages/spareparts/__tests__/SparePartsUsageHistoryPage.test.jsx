import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

vi.mock('../../../context/AuthContext', () => ({
  useAuth: () => ({ plant: { id: 'p1', name: 'Prayagraj', org_id: 'org1' } }),
}))

vi.mock('../../../lib/supabase', () => {
  const supabase = { from: vi.fn() }
  return { supabase }
})

import { supabase } from '../../../lib/supabase'
import SparePartsUsageHistoryPage from '../SparePartsUsageHistoryPage'

function chain(result) {
  const c = {
    select: vi.fn(() => c),
    eq: vi.fn(() => c),
    gte: vi.fn(() => c),
    lte: vi.fn(() => c),
    order: vi.fn(() => c),
    then: (resolve, reject) => Promise.resolve(result).then(resolve, reject),
  }
  return c
}

describe('SparePartsUsageHistoryPage', () => {
  beforeEach(() => {
    supabase.from.mockReset()
  })

  it('still shows older free-text machine names when machine_id is missing', async () => {
    supabase.from.mockImplementation(() => chain({
      data: [{
        id: 'u-old',
        usage_date: '2026-12-01',
        quantity: 2,
        machine_name: 'Conveyor Belt',
        machine_id: null,
        machines: null,
        purpose: 'Breakdown Repair',
        issued_to: 'Ravi',
        spare_parts: { name: 'Bearing 6205', unit: 'pcs', brand: 'SKF', category: 'Bearing' },
      }],
      error: null,
    }))
    render(
      <MemoryRouter>
        <SparePartsUsageHistoryPage />
      </MemoryRouter>,
    )
    expect(await screen.findByText('Bearing 6205')).toBeInTheDocument()
    expect(screen.getByText(/Conveyor Belt/)).toBeInTheDocument()
  })

  it('prefers the linked plant machine name on new rows', async () => {
    supabase.from.mockImplementation(() => chain({
      data: [{
        id: 'u-new',
        usage_date: '2026-12-02',
        quantity: 1,
        machine_name: 'Hammer Mill',
        machine_id: 'm1',
        machines: { name: 'Hammer Mill' },
        purpose: 'Preventive Maintenance',
        issued_to: 'Amit',
        spare_parts: { name: 'Oil Seal', unit: 'pcs', brand: 'SKF', category: 'Seals' },
      }],
      error: null,
    }))
    render(
      <MemoryRouter>
        <SparePartsUsageHistoryPage />
      </MemoryRouter>,
    )
    expect(await screen.findByText('Oil Seal')).toBeInTheDocument()
    expect(screen.getByText(/Hammer Mill/)).toBeInTheDocument()
  })
})
