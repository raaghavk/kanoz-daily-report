import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { useState } from 'react'

const authState = {
  plant: { id: 'p1', name: 'Prayagraj', org_id: 'org1' },
}

vi.mock('../../../context/AuthContext', () => ({
  useAuth: () => authState,
}))

vi.mock('../../../components/Toast', () => ({
  showToast: vi.fn(),
}))

const uploadSparePartBill = vi.fn()

vi.mock('../../../lib/billUpload', async () => {
  const actual = await vi.importActual('../../../lib/billUpload')
  return {
    ...actual,
    uploadSparePartBill: (...args) => uploadSparePartBill(...args),
  }
})

vi.mock('../../../lib/supabase', () => {
  const supabase = {
    from: vi.fn(),
    storage: { from: vi.fn() },
  }
  return { supabase }
})

import { supabase } from '../../../lib/supabase'
import { showToast } from '../../../components/Toast'
import StockInPage from '../StockInPage'

function chain(result) {
  const c = {
    select: vi.fn(() => c),
    insert: vi.fn(() => c),
    upsert: vi.fn(() => Promise.resolve(result)),
    eq: vi.fn(() => c),
    order: vi.fn(() => c),
    maybeSingle: vi.fn(() => Promise.resolve(result)),
    then: (resolve, reject) => Promise.resolve(result).then(resolve, reject),
  }
  return c
}

const part = { id: 'part1', name: 'Bearing 6205', unit: 'pcs', category: 'Bearing', brand: 'SKF' }
const supplier = { id: 'sup1', name: 'Rajesh Electricals' }

function mockLoad({ parts = [part], suppliers = [supplier], plants = [{ id: 'p1', name: 'Prayagraj' }], error = null, hang = false } = {}) {
  supabase.from.mockImplementation((table) => {
    if (hang) return chain(new Promise(() => {}))
    if (error) return chain({ data: null, error })
    if (table === 'spare_parts') return chain({ data: parts, error: null })
    if (table === 'spare_parts_suppliers') return chain({ data: suppliers, error: null })
    if (table === 'plants') return chain({ data: plants, error: null })
    if (table === 'spare_parts_plant_config') {
      const c = chain({ data: null, error: null })
      c.upsert = vi.fn(() => Promise.resolve({ error: null }))
      return c
    }
    if (table === 'spare_parts_purchases') {
      const c = chain({ data: [{ id: 'pur1' }], error: null })
      c.insert = vi.fn(() => c)
      return c
    }
    return chain({ data: [], error: null })
  })
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/spare-parts/stock-in']}>
      <Routes>
        <Route path="/spare-parts/stock-in" element={<StockInPage />} />
        <Route path="/spare-parts" element={<div>Spare home</div>} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('StockInPage load and save errors', () => {
  beforeEach(() => {
    authState.plant = { id: 'p1', name: 'Prayagraj', org_id: 'org1' }
    uploadSparePartBill.mockReset()
    showToast.mockReset()
    supabase.from.mockReset()
  })

  it('shows a readable error and retry instead of an endless spinner when load fails', async () => {
    mockLoad({ error: { message: 'JWT expired' } })
    renderPage()
    expect(screen.getByText(/loading purchase form/i)).toBeInTheDocument()
    expect(await screen.findByRole('alert')).toHaveTextContent('JWT expired')
    expect(screen.getByRole('button', { name: /try again/i })).toBeInTheDocument()
    expect(screen.queryByText(/loading purchase form/i)).not.toBeInTheDocument()

    mockLoad()
    fireEvent.click(screen.getByRole('button', { name: /try again/i }))
    expect(await screen.findByText(/upload bill pdf \/ photo/i)).toBeInTheDocument()
  })

  it('does not replace the form with a spinner when plant object identity changes', async () => {
    mockLoad()
    function Harness() {
      const [, setTick] = useState(0)
      return (
        <div>
          <button type="button" onClick={() => {
            authState.plant = { id: 'p1', name: 'Prayagraj', org_id: 'org1' }
            setTick(n => n + 1)
          }}>refresh plant object</button>
          <StockInPage />
        </div>
      )
    }
    render(
      <MemoryRouter initialEntries={['/spare-parts/stock-in']}>
        <Harness />
      </MemoryRouter>,
    )
    expect(await screen.findByText(/upload bill pdf \/ photo/i)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /refresh plant object/i }))
    expect(screen.getByText(/upload bill pdf \/ photo/i)).toBeInTheDocument()
    expect(screen.queryByText(/loading purchase form/i)).not.toBeInTheDocument()
  })

  it('shows upload failure with a retry instead of only a toast', async () => {
    mockLoad()
    uploadSparePartBill.mockRejectedValue(new Error('Failed to fetch'))
    renderPage()
    expect(await screen.findByText(/upload bill pdf \/ photo/i)).toBeInTheDocument()

    const input = document.querySelector('input[type="file"]')
    const file = new File(['x'], 'bill.jpg', { type: 'image/jpeg' })
    await act(async () => {
      fireEvent.change(input, { target: { files: [file] } })
    })

    expect(await screen.findByRole('alert')).toHaveTextContent(/network error while uploading/i)
    expect(screen.getByRole('button', { name: /retry upload/i })).toBeInTheDocument()

    uploadSparePartBill.mockResolvedValue('https://cdn.example/bill.jpg')
    fireEvent.click(screen.getByRole('button', { name: /retry upload/i }))
    expect(await screen.findByText(/view bill image/i)).toBeInTheDocument()
  })

  it('shows a readable save error and lets the user retry confirm', async () => {
    mockLoad()
    uploadSparePartBill.mockResolvedValue('https://cdn.example/bill.jpg')
    let insertCalls = 0
    supabase.from.mockImplementation((table) => {
      if (table === 'spare_parts') return chain({ data: [part], error: null })
      if (table === 'spare_parts_suppliers') return chain({ data: [supplier], error: null })
      if (table === 'plants') return chain({ data: [{ id: 'p1', name: 'Prayagraj' }], error: null })
      if (table === 'spare_parts_plant_config') {
        const c = chain({ data: null, error: null })
        c.upsert = vi.fn(() => Promise.resolve({ error: null }))
        return c
      }
      if (table === 'spare_parts_purchases') {
        const c = chain({ data: null, error: null })
        c.insert = vi.fn(() => {
          insertCalls += 1
          if (insertCalls === 1) {
            return chain({ data: null, error: { message: 'Failed to fetch' } })
          }
          return chain({ data: [{ id: 'pur1' }], error: null })
        })
        return c
      }
      return chain({ data: [], error: null })
    })

    renderPage()
    expect(await screen.findByText(/upload bill pdf \/ photo/i)).toBeInTheDocument()

    fireEvent.change(screen.getByRole('combobox', { name: 'Part' }), { target: { value: 'part1' } })
    fireEvent.change(screen.getByRole('combobox', { name: 'Supplier' }), { target: { value: 'sup1' } })
    fireEvent.change(screen.getByLabelText('Quantity'), { target: { value: '2' } })
    fireEvent.change(screen.getByLabelText('Rate per unit'), { target: { value: '100' } })
    fireEvent.change(screen.getByLabelText('Purchased by'), { target: { value: 'Ravi' } })
    fireEvent.change(screen.getByLabelText('Warranty duration months'), { target: { value: '12' } })
    fireEvent.change(await screen.findByLabelText('Minimum stock level'), { target: { value: '1' } })

    const input = document.querySelector('input[type="file"]')
    await act(async () => {
      fireEvent.change(input, { target: { files: [new File(['x'], 'bill.jpg', { type: 'image/jpeg' })] } })
    })
    expect(await screen.findByText(/view bill image/i)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /review & save/i }))
    expect(await screen.findByText(/everything looks good/i)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /confirm & save/i }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/could not save purchase/i)
    expect(screen.getByRole('button', { name: /retry save/i })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /retry save/i }))
    await waitFor(() => {
      expect(insertCalls).toBe(2)
    })
  })

  it('shows machine checkboxes and expected life hours on Add New Part', async () => {
    mockLoad()
    supabase.from.mockImplementation((table) => {
      if (table === 'spare_parts') return chain({ data: [part], error: null })
      if (table === 'spare_parts_suppliers') return chain({ data: [supplier], error: null })
      if (table === 'plants') return chain({ data: [{ id: 'p1', name: 'Prayagraj' }], error: null })
      if (table === 'machines') return chain({ data: [{ id: 'm1', name: 'Hammer Mill' }], error: null })
      return chain({ data: [], error: null })
    })
    renderPage()
    expect(await screen.findByText(/upload bill pdf \/ photo/i)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /add new part/i }))
    expect(await screen.findByRole('heading', { name: 'Add New Part' })).toBeInTheDocument()
    expect(await screen.findByRole('checkbox', { name: 'Hammer Mill' })).toBeInTheDocument()
    expect(screen.getByLabelText('Expected life in hours')).toBeInTheDocument()
    expect(screen.getByText(/optional, hours/i)).toBeInTheDocument()
  })
})
