import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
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
const hammer = { id: 'm1', name: 'Hammer Mill' }

function mockLoad({
  parts = [part],
  machines = [hammer],
  purchases = [{ part_id: 'part1', quantity: 10 }],
  usage = [],
  config = null,
  insertUsage,
  insertMachine,
} = {}) {
  supabase.from.mockImplementation((table) => {
    if (table === 'spare_parts') return chain({ data: parts, error: null })
    if (table === 'machines') {
      const c = chain({ data: machines, error: null })
      c.insert = insertMachine || vi.fn(() => {
        const created = { id: 'm-new', name: 'Crusher' }
        return chain({ data: created, error: null })
      })
      return c
    }
    if (table === 'spare_parts_purchases') return chain({ data: purchases, error: null })
    if (table === 'spare_parts_usage') {
      const c = chain({ data: usage, error: null })
      c.insert = insertUsage || vi.fn(() => chain({ data: [{ id: 'u1' }], error: null }))
      return c
    }
    if (table === 'spare_parts_plant_config') return chain({ data: config, error: null })
    return chain({ data: [], error: null })
  })
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/spare-parts/issue']}>
      <Routes>
        <Route path="/spare-parts/issue" element={<IssuePartPage />} />
        <Route path="/spare-parts" element={<div>Spare home</div>} />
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

  it('adds a machine from this screen into the plant machines list and selects it', async () => {
    const insertMachine = vi.fn(() => {
      const created = { id: 'm-new', name: 'Crusher' }
      const c = chain({ data: created, error: null })
      c.select = vi.fn(() => c)
      c.single = vi.fn(() => Promise.resolve({ data: created, error: null }))
      return c
    })
    mockLoad({ machines: [], insertMachine })
    renderPage()
    expect(await screen.findByText(/no machines on this plant yet/i)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /add machine/i }))
    const dialog = await screen.findByRole('dialog', { name: 'Add Machine' })
    fireEvent.change(within(dialog).getByLabelText('New machine name'), { target: { value: 'Crusher' } })
    fireEvent.click(within(dialog).getByRole('button', { name: /add machine/i }))
    await waitFor(() => expect(insertMachine).toHaveBeenCalled())
    expect(insertMachine.mock.calls[0][0]).toMatchObject({
      plant_id: 'p1',
      name: 'Crusher',
      is_active: true,
    })
    await waitFor(() => {
      expect(screen.getByRole('combobox', { name: 'Machine / Equipment' })).toHaveValue('m-new')
    })
    expect(screen.queryByText('Add Machine')).not.toBeInTheDocument()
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
