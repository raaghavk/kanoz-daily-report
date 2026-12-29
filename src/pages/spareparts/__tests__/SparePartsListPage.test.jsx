import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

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
import { showToast } from '../../../components/Toast'
import SparePartsListPage from '../SparePartsListPage'

const machines = [
  { id: 'm1', name: 'Hammer Mill' },
  { id: 'm2', name: 'Pellet Mill' },
]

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

describe('SparePartsListPage Add New Part', () => {
  let lastInsert
  let lastMachineInsert

  beforeEach(() => {
    showToast.mockReset()
    lastInsert = null
    lastMachineInsert = null
    supabase.from.mockImplementation((table) => {
      if (table === 'spare_parts') {
        const c = chain({ data: [{ id: 'part-new', name: 'Bearing 6205', unit: 'pcs', expected_life_hours: 2000 }], error: null })
        c.insert = vi.fn((rows) => {
          lastInsert = rows
          return c
        })
        return c
      }
      if (table === 'machines') return chain({ data: machines, error: null })
      if (table === 'spare_parts_plant_machines') {
        const c = chain({ data: [], error: null })
        c.insert = vi.fn((rows) => {
          lastMachineInsert = rows
          return chain({ data: rows, error: null })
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

  async function openAdd() {
    render(
      <MemoryRouter>
        <SparePartsListPage />
      </MemoryRouter>,
    )
    await screen.findByText(/no parts added yet/i)
    fireEvent.click(screen.getByTitle('Add Part'))
    expect(await screen.findByText('Add New Part')).toBeInTheDocument()
  }

  it('shows optional machine checkboxes and expected life in hours', async () => {
    await openAdd()
    expect(screen.getByText(/used on machines/i)).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Hammer Mill' })).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Pellet Mill' })).toBeInTheDocument()
    expect(screen.getByLabelText('Expected life in hours')).toBeInTheDocument()
    expect(screen.getByText(/optional, hours/i)).toBeInTheDocument()
  })

  it('rejects a non-positive expected life', async () => {
    await openAdd()
    fireEvent.change(screen.getByPlaceholderText(/bearing 6205/i), { target: { value: 'Bearing 6205' } })
    fireEvent.change(screen.getAllByRole('combobox')[0], { target: { value: 'SKF' } })
    fireEvent.change(screen.getAllByRole('combobox')[1], { target: { value: 'Bearing' } })
    fireEvent.change(screen.getByLabelText('Expected life in hours'), { target: { value: '0' } })
    fireEvent.click(screen.getByText('Add Part'))
    expect(showToast).toHaveBeenCalledWith('Expected life must be a positive number of hours', 'error')
    expect(lastInsert).toBeNull()
  })

  it('saves expected life and selected machines', async () => {
    await openAdd()
    fireEvent.change(screen.getByPlaceholderText(/bearing 6205/i), { target: { value: 'Bearing 6205' } })
    fireEvent.change(screen.getAllByRole('combobox')[0], { target: { value: 'SKF' } })
    fireEvent.change(screen.getAllByRole('combobox')[1], { target: { value: 'Bearing' } })
    fireEvent.change(screen.getByLabelText('Expected life in hours'), { target: { value: '2000' } })
    fireEvent.click(screen.getByRole('checkbox', { name: 'Hammer Mill' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Pellet Mill' }))
    fireEvent.click(screen.getByText('Add Part'))
    await waitFor(() => expect(lastInsert).toBeTruthy())
    expect(lastInsert[0].expected_life_hours).toBe(2000)
    expect(lastMachineInsert).toEqual([
      { org_id: 'org1', plant_id: 'p1', part_id: 'part-new', machine_id: 'm1' },
      { org_id: 'org1', plant_id: 'p1', part_id: 'part-new', machine_id: 'm2' },
    ])
  })
})
