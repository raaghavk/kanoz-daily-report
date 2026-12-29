import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

const authState = {
  plant: { id: 'p1', name: 'Prayagraj', org_id: 'org1' },
  employee: { id: 'e1' },
}

vi.mock('../../../context/AuthContext', () => ({
  useAuth: () => authState,
}))

vi.mock('../../../components/Toast', () => ({
  showToast: vi.fn(),
}))

vi.mock('../../../lib/supabase', () => {
  const supabase = { from: vi.fn() }
  return { supabase }
})

import { supabase } from '../../../lib/supabase'
import { showToast } from '../../../components/Toast'
import PartDetailPage from '../PartDetailPage'

const part = {
  id: 'part1',
  name: 'Bearing 6205',
  part_number: 'SKF-6205',
  brand: 'SKF',
  category: 'Bearing',
  unit: 'pcs',
  notes: 'Front mill',
  expected_life_hours: 2000,
  min_stock_level: 2,
}

function chain(result) {
  const c = {
    select: vi.fn(() => c),
    insert: vi.fn(() => c),
    update: vi.fn(() => c),
    delete: vi.fn(() => c),
    eq: vi.fn(() => c),
    in: vi.fn(() => c),
    order: vi.fn(() => c),
    maybeSingle: vi.fn(() => Promise.resolve(result)),
    single: vi.fn(() => Promise.resolve(result)),
    then: (resolve, reject) => Promise.resolve(result).then(resolve, reject),
  }
  return c
}

describe('PartDetailPage expected life and machines', () => {
  let lastUpdate
  let lastMachineInsert

  beforeEach(() => {
    showToast.mockReset()
    lastUpdate = null
    lastMachineInsert = null
    supabase.from.mockImplementation((table) => {
      if (table === 'spare_parts') {
        const c = chain({ data: part, error: null })
        c.update = vi.fn((row) => {
          lastUpdate = row
          return chain({ data: { ...part, ...row }, error: null })
        })
        c.single = vi.fn(() => Promise.resolve({ data: part, error: null }))
        return c
      }
      if (table === 'spare_parts_purchases') return chain({ data: [], error: null })
      if (table === 'spare_parts_usage') return chain({ data: [], error: null })
      if (table === 'plants') return chain({ data: [{ id: 'p1', name: 'Prayagraj' }], error: null })
      if (table === 'spare_parts_plant_config') {
        const c = chain({ data: [], error: null })
        c.maybeSingle = vi.fn(() => Promise.resolve({
          data: { default_machine_id: 'm1' },
          error: null,
        }))
        return c
      }
      if (table === 'machines') return chain({
        data: [{ id: 'm1', name: 'Hammer Mill' }, { id: 'm2', name: 'Pellet Mill' }],
        error: null,
      })
      if (table === 'spare_parts_plant_machines') {
        const c = chain({ data: [{ machine_id: 'm1' }], error: null })
        c.insert = vi.fn((rows) => {
          lastMachineInsert = rows
          return chain({ data: rows, error: null })
        })
        return c
      }
      return chain({ data: [], error: null })
    })
  })

  function renderPage() {
    return render(
      <MemoryRouter initialEntries={['/spare-parts/parts/part1']}>
        <Routes>
          <Route path="/spare-parts/parts/:id" element={<PartDetailPage />} />
        </Routes>
      </MemoryRouter>,
    )
  }

  it('shows expected life in hours and attributed machines', async () => {
    renderPage()
    expect(await screen.findByText(/2,000 hours/)).toBeInTheDocument()
    expect(screen.getByText(/Hammer Mill/)).toBeInTheDocument()
  })

  it('opens edit with expected life and lets you save a new value', async () => {
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: /edit part/i }))
    const hours = await screen.findByLabelText('Expected life in hours')
    expect(hours).toHaveValue(2000)
    fireEvent.change(hours, { target: { value: '1500' } })
    fireEvent.click(screen.getByRole('checkbox', { name: 'Pellet Mill' }))
    fireEvent.click(screen.getByRole('button', { name: /save changes/i }))
    await waitFor(() => expect(lastUpdate).toBeTruthy())
    expect(lastUpdate.expected_life_hours).toBe(1500)
    expect(lastMachineInsert.map(r => r.machine_id).sort()).toEqual(['m1', 'm2'])
  })

  it('rejects a non-positive expected life on edit', async () => {
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: /edit part/i }))
    fireEvent.change(await screen.findByLabelText('Expected life in hours'), { target: { value: '-1' } })
    fireEvent.click(screen.getByRole('button', { name: /save changes/i }))
    expect(showToast).toHaveBeenCalledWith('Expected life must be a positive number of hours', 'error')
    expect(lastUpdate).toBeNull()
  })
})
