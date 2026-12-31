import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

const authState = {
  plant: { id: 'p1', name: 'Prayagraj', org_id: 'org1' },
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
import IssuePartPage from '../IssuePartPage'

function chain(result) {
  const c = {
    select: vi.fn(() => c),
    insert: vi.fn(() => c),
    eq: vi.fn(() => c),
    in: vi.fn(() => c),
    order: vi.fn(() => c),
    maybeSingle: vi.fn(() => Promise.resolve(result)),
    single: vi.fn(() => Promise.resolve(result)),
    then: (resolve, reject) => Promise.resolve(result).then(resolve, reject),
  }
  return c
}

const part = { id: 'part1', name: 'Bearing 6205', unit: 'pcs', category: 'Bearing', brand: 'SKF' }
const part2 = { id: 'part2', name: 'V-Belt', unit: 'pcs', category: 'Belt', brand: 'Fenner' }
const hammer = { id: 'm1', name: 'Hammer Mill' }
const logEater = { id: 'm2', name: 'Log Eater' }
const pellet = { id: 'm3', name: 'Pellet Mill' }

function mockLoad({
  parts = [part],
  machines = [hammer],
  purchases = [{ part_id: 'part1', quantity: 10 }],
  usage = [],
  config = null,
  partMachines = {},
  insertUsage,
} = {}) {
  supabase.from.mockImplementation((table) => {
    if (table === 'spare_parts') return chain({ data: parts, error: null })
    if (table === 'machines') return chain({ data: machines, error: null })
    if (table === 'spare_parts_purchases') return chain({ data: purchases, error: null })
    if (table === 'spare_parts_usage') {
      const c = chain({ data: usage, error: null })
      c.insert = insertUsage || vi.fn(() => chain({ data: [{ id: 'u1' }], error: null }))
      return c
    }
    if (table === 'spare_parts_plant_config') return chain({ data: config, error: null })
    if (table === 'spare_parts_plant_machines') {
      const c = chain({ data: [], error: null })
      c.eq = vi.fn((col, val) => {
        if (col === 'part_id' && partMachines[val]) {
          return chain({ data: partMachines[val], error: null })
        }
        return c
      })
      return c
    }
    return chain({ data: [], error: null })
  })
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/spare-parts/issue']}>
      <Routes>
        <Route path="/spare-parts/issue" element={<IssuePartPage />} />
        <Route path="/spare-parts" element={<div>Spare home</div>} />
        <Route path="/admin" element={<div>Plant Settings</div>} />
      </Routes>
    </MemoryRouter>,
  )
}

async function fillRequiredExcept(skip = []) {
  if (!skip.includes('part')) fireEvent.change(screen.getByRole('combobox', { name: 'Part' }), { target: { value: 'part1' } })
  if (!skip.includes('quantity')) fireEvent.change(screen.getByLabelText('Quantity Used'), { target: { value: '2' } })
  if (!skip.includes('machine')) fireEvent.change(screen.getByRole('combobox', { name: 'Machine / Equipment' }), { target: { value: 'm1' } })
  if (!skip.includes('purpose')) fireEvent.change(screen.getByRole('combobox', { name: 'Purpose' }), { target: { value: 'Preventive Maintenance' } })
  if (!skip.includes('issued')) fireEvent.change(screen.getByLabelText('Issued To'), { target: { value: 'Ravi' } })
}

describe('IssuePartPage required fields and machine list', () => {
  beforeEach(() => {
    authState.plant = { id: 'p1', name: 'Prayagraj', org_id: 'org1' }
    showToast.mockReset()
    supabase.from.mockReset()
  })

  it('blocks save until machine, purpose, and issued-to are filled; notes stay optional', async () => {
    const insert = vi.fn(() => chain({ data: [{ id: 'u1' }], error: null }))
    mockLoad({ insertUsage: insert })
    renderPage()
    expect(await screen.findByRole('combobox', { name: 'Part' })).toBeInTheDocument()

    fireEvent.change(screen.getByRole('combobox', { name: 'Part' }), { target: { value: 'part1' } })
    fireEvent.change(screen.getByLabelText('Quantity Used'), { target: { value: '2' } })
    fireEvent.click(screen.getByRole('button', { name: /record usage/i }))
    expect(showToast).toHaveBeenCalledWith('Please select a machine', 'error')
    expect(insert).not.toHaveBeenCalled()

    fireEvent.change(screen.getByRole('combobox', { name: 'Machine / Equipment' }), { target: { value: 'm1' } })
    fireEvent.click(screen.getByRole('button', { name: /record usage/i }))
    expect(showToast).toHaveBeenCalledWith('Please select a purpose', 'error')

    fireEvent.change(screen.getByRole('combobox', { name: 'Purpose' }), { target: { value: 'Preventive Maintenance' } })
    fireEvent.click(screen.getByRole('button', { name: /record usage/i }))
    expect(showToast).toHaveBeenCalledWith('Please enter who it was issued to', 'error')

    fireEvent.change(screen.getByLabelText('Issued To'), { target: { value: 'Ravi' } })
    fireEvent.click(screen.getByRole('button', { name: /record usage/i }))
    await waitFor(() => expect(insert).toHaveBeenCalled())
    const row = insert.mock.calls[0][0][0]
    expect(row.machine_id).toBe('m1')
    expect(row.machine_name).toBe('Hammer Mill')
    expect(row.purpose).toBe('Preventive Maintenance')
    expect(row.issued_to).toBe('Ravi')
    expect(row.notes).toBeNull()
  })

  it('preselects the part default machine from plant config', async () => {
    mockLoad({ config: { default_machine_id: 'm1' } })
    renderPage()
    expect(await screen.findByRole('combobox', { name: 'Part' })).toBeInTheDocument()
    fireEvent.change(screen.getByRole('combobox', { name: 'Part' }), { target: { value: 'part1' } })
    await waitFor(() => {
      expect(screen.getByRole('combobox', { name: 'Machine / Equipment' })).toHaveValue('m1')
    })
  })

  it('preselects only when the part is attributed to exactly one machine, and lists it first', async () => {
    mockLoad({
      parts: [part, part2],
      machines: [hammer, logEater, pellet],
      purchases: [{ part_id: 'part1', quantity: 10 }, { part_id: 'part2', quantity: 5 }],
      partMachines: { part1: [{ machine_id: 'm3' }] },
    })
    renderPage()
    expect(await screen.findByRole('combobox', { name: 'Part' })).toBeInTheDocument()
    fireEvent.change(screen.getByRole('combobox', { name: 'Part' }), { target: { value: 'part1' } })
    await waitFor(() => {
      const partSelect = screen.getByRole('combobox', { name: 'Part' })
      if (partSelect.value !== 'part1') {
        fireEvent.change(partSelect, { target: { value: 'part1' } })
      }
      expect(screen.getByRole('combobox', { name: 'Part' })).toHaveValue('part1')
      expect(screen.getByRole('combobox', { name: 'Machine / Equipment' })).toHaveValue('m3')
    }, { timeout: 4000, interval: 50 })
    const machineSelect = screen.getByRole('combobox', { name: 'Machine / Equipment' })
    const options = [...machineSelect.querySelectorAll('option')].map(o => o.textContent)
    expect(options.slice(1, 4)).toEqual(['Pellet Mill', 'Hammer Mill', 'Log Eater'])
  })

  it('does not preselect when the part is attributed to more than one machine', async () => {
    mockLoad({
      parts: [part, part2],
      machines: [hammer, logEater, pellet],
      purchases: [{ part_id: 'part1', quantity: 10 }, { part_id: 'part2', quantity: 5 }],
      partMachines: { part2: [{ machine_id: 'm1' }, { machine_id: 'm3' }] },
    })
    renderPage()
    expect(await screen.findByRole('combobox', { name: 'Part' })).toBeInTheDocument()
    fireEvent.change(screen.getByRole('combobox', { name: 'Part' }), { target: { value: 'part2' } })
    await waitFor(() => {
      const machineSelect = screen.getByRole('combobox', { name: 'Machine / Equipment' })
      const options = [...machineSelect.querySelectorAll('option')].map(o => o.textContent)
      expect(options.slice(1, 3)).toEqual(['Hammer Mill', 'Pellet Mill'])
      expect(machineSelect).toHaveValue('')
    })
  })

  it('points to plant settings when there are no active machines and does not insert', async () => {
    const insert = vi.fn(() => chain({ data: [{ id: 'u1' }], error: null }))
    mockLoad({ machines: [], insertUsage: insert })
    renderPage()
    expect(await screen.findByRole('status')).toHaveTextContent(/plant settings/i)
    expect(screen.getByRole('link', { name: /plant settings/i })).toHaveAttribute('href', '/admin')
    expect(screen.queryByRole('combobox', { name: 'Machine / Equipment' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /add machine/i })).not.toBeInTheDocument()
    fireEvent.change(screen.getByRole('combobox', { name: 'Part' }), { target: { value: 'part1' } })
    fireEvent.change(screen.getByLabelText('Quantity Used'), { target: { value: '2' } })
    fireEvent.change(screen.getByRole('combobox', { name: 'Purpose' }), { target: { value: 'Preventive Maintenance' } })
    fireEvent.change(screen.getByLabelText('Issued To'), { target: { value: 'Ravi' } })
    fireEvent.click(screen.getByRole('button', { name: /record usage/i }))
    expect(showToast).toHaveBeenCalledWith('Add machines in Plant Settings before recording usage', 'error')
    expect(insert).not.toHaveBeenCalled()
  })

  it('does not insert usage when notes are the only filled extra field', async () => {
    const insert = vi.fn(() => chain({ data: [{ id: 'u1' }], error: null }))
    mockLoad({ insertUsage: insert })
    renderPage()
    expect(await screen.findByRole('combobox', { name: 'Part' })).toBeInTheDocument()
    await fillRequiredExcept(['machine', 'purpose', 'issued'])
    fireEvent.change(screen.getByLabelText('Notes'), { target: { value: 'left on the floor' } })
    fireEvent.click(screen.getByRole('button', { name: /record usage/i }))
    expect(insert).not.toHaveBeenCalled()
  })
})
