import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

const authState = { plant: { id: 'p1', name: 'Prayagraj', org_id: 'org1' } }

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
import IssuePartPage from '../IssuePartPage'

const parts = [
  { id: 'part1', name: 'Bearing 6205', unit: 'pcs', category: 'Bearing', brand: 'SKF' },
  { id: 'part2', name: 'V-Belt', unit: 'pcs', category: 'Belt', brand: 'Fenner' },
]
const machines = [
  { id: 'm1', name: 'Hammer Mill' },
  { id: 'm2', name: 'Log Eater' },
  { id: 'm3', name: 'Pellet Mill' },
]

function chain(result) {
  const c = {
    select: vi.fn(() => c),
    insert: vi.fn(() => c),
    eq: vi.fn(() => c),
    in: vi.fn(() => c),
    order: vi.fn(() => c),
    maybeSingle: vi.fn(() => Promise.resolve(result)),
    then: (resolve, reject) => Promise.resolve(result).then(resolve, reject),
  }
  return c
}

describe('IssuePartPage machine list', () => {
  beforeEach(() => {
    supabase.from.mockImplementation((table) => {
      if (table === 'spare_parts') return chain({ data: parts, error: null })
      if (table === 'machines') return chain({ data: machines, error: null })
      if (table === 'spare_parts_purchases') return chain({ data: [{ part_id: 'part1', quantity: 10 }, { part_id: 'part2', quantity: 5 }], error: null })
      if (table === 'spare_parts_usage') return chain({ data: [], error: null })
      if (table === 'spare_parts_plant_machines') {
        const c = chain({ data: [], error: null })
        c.eq = vi.fn((col, val) => {
          if (col === 'part_id' && val === 'part1') {
            return chain({ data: [{ machine_id: 'm3' }], error: null })
          }
          if (col === 'part_id' && val === 'part2') {
            return chain({ data: [{ machine_id: 'm1' }, { machine_id: 'm3' }], error: null })
          }
          return c
        })
        return c
      }
      if (table === 'spare_parts_plant_config') {
        const c = chain({ data: null, error: null })
        c.maybeSingle = vi.fn(() => Promise.resolve({ data: null, error: null }))
        return c
      }
      return chain({ data: [], error: null })
    })
  })

  function renderPage() {
    return render(
      <MemoryRouter initialEntries={['/spare-parts/issue']}>
        <Routes>
          <Route path="/spare-parts/issue" element={<IssuePartPage />} />
        </Routes>
      </MemoryRouter>,
    )
  }

  it('preselects the machine when the part has exactly one, and lists it first', async () => {
    renderPage()
    const partSelect = await screen.findByDisplayValue('Select part')
    fireEvent.change(partSelect, { target: { value: 'part1' } })
    const machineSelect = await screen.findByLabelText('Machine / Equipment')
    await waitFor(() => expect(machineSelect.value).toBe('Pellet Mill'))
    const options = [...machineSelect.querySelectorAll('option')].map(o => o.textContent)
    expect(options.slice(1, 4)).toEqual(['Pellet Mill', 'Hammer Mill', 'Log Eater'])
  })

  it('does not preselect when the part is attributed to more than one machine', async () => {
    renderPage()
    const partSelect = await screen.findByDisplayValue('Select part')
    fireEvent.change(partSelect, { target: { value: 'part2' } })
    await waitFor(() => {
      const machineSelect = screen.getByLabelText('Machine / Equipment')
      const options = [...machineSelect.querySelectorAll('option')].map(o => o.textContent)
      expect(options.slice(1, 3)).toEqual(['Hammer Mill', 'Pellet Mill'])
      expect(machineSelect.value).toBe('')
    })
  })
})
