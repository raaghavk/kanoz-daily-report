import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { OWNER_PHONE_DUMMY } from '../../../lib/indianMobile'

vi.mock('../../../context/AuthContext', () => {
  const plant = { id: 'p1', name: 'Prayagraj', org_id: 'org1' }
  return { useAuth: () => ({ plant }) }
})

vi.mock('../../../components/Toast', () => ({
  showToast: vi.fn(),
}))

vi.mock('@tanstack/react-query', () => ({
  useQuery: () => ({ data: [], refetch: vi.fn() }),
}))

vi.mock('../../../lib/supabase', () => {
  const supabase = { from: vi.fn() }
  return { supabase }
})

import { supabase } from '../../../lib/supabase'
import { showToast } from '../../../components/Toast'
import TransporterDetail from '../TransporterDetail'

const transporter = {
  id: 'tr1',
  org_id: 'org1',
  name: 'Umesh Yadav',
  phone: '+911234567890',
  address: 'Prayagraj',
  category: 'Tractor',
  vehicle_number: 'UP70AB1234',
  driver_name: '',
  driver_phone: '',
}

function chain(result, { update } = {}) {
  const c = {
    select: vi.fn(() => c),
    update: update || vi.fn(() => c),
    eq: vi.fn(() => c),
    order: vi.fn(() => c),
    limit: vi.fn(() => c),
    single: vi.fn(() => Promise.resolve(result)),
    then: (resolve, reject) => Promise.resolve(result).then(resolve, reject),
  }
  return c
}

describe('TransporterDetail owner phone', () => {
  function renderPage() {
    return render(
      <MemoryRouter initialEntries={['/transporters/tr1']}>
        <Routes>
          <Route path="/transporters/:id" element={<TransporterDetail />} />
        </Routes>
      </MemoryRouter>,
    )
  }

  beforeEach(() => {
    showToast.mockReset()
  })

  it('rejects saving a dummy owner number on edit', async () => {
    const update = vi.fn(() => chain({ data: null, error: null }))
    supabase.from.mockImplementation((table) => {
      if (table === 'transporters') return chain({ data: transporter, error: null }, { update })
      return chain({ data: [], error: null })
    })

    renderPage()
    expect(await screen.findByText('Transporter Details')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /edit transporter/i }))
    expect(await screen.findByText('Edit Transporter')).toBeInTheDocument()
    expect(screen.getByLabelText('Vehicle owner phone')).toHaveValue('1234567890')

    fireEvent.click(screen.getByRole('button', { name: /save changes/i }))
    expect(showToast).toHaveBeenCalledWith(OWNER_PHONE_DUMMY, 'error')
    expect(update).not.toHaveBeenCalled()
  })

  it('saves a real owner mobile as +91…', async () => {
    const update = vi.fn(() => chain({ data: null, error: null }))
    supabase.from.mockImplementation((table) => {
      if (table === 'transporters') return chain({ data: transporter, error: null }, { update })
      return chain({ data: [], error: null })
    })

    renderPage()
    expect(await screen.findByText('Transporter Details')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /edit transporter/i }))
    expect(await screen.findByText('Edit Transporter')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Vehicle owner phone'), { target: { value: '8858092006' } })
    fireEvent.click(screen.getByRole('button', { name: /save changes/i }))

    await waitFor(() => expect(update).toHaveBeenCalled())
    expect(update.mock.calls[0][0].phone).toBe('+918858092006')
    expect(showToast).toHaveBeenCalledWith('Transporter updated successfully', 'success')
  })
})
