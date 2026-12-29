import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

vi.mock('../../../context/AuthContext', () => ({
  useAuth: () => ({ plant: { id: 'p1', name: 'Prayagraj', org_id: 'org1' } }),
}))

vi.mock('../../../components/Toast', () => ({
  showToast: vi.fn(),
}))

vi.mock('../../../lib/supabase', () => {
  const supabase = { from: vi.fn() }
  return { supabase }
})

import { supabase } from '../../../lib/supabase'
import SparePartsSuppliersPage from '../SparePartsSuppliersPage'

const yulong = {
  id: 'sup-1',
  name: 'Yulong Gattuwala',
  contact_person: 'Ravi',
  phone: '+919876543210',
  alternate_phone: '',
  address: 'Gattuwala',
  gst_number: '09AAAAA0000A1Z5',
  category: 'Mechanical',
  notes: 'Bearings',
  is_active: true,
}

function chain(result) {
  const c = {
    select: vi.fn(() => c),
    insert: vi.fn(() => c),
    update: vi.fn(() => c),
    eq: vi.fn(() => c),
    order: vi.fn(() => c),
    then: (resolve, reject) => Promise.resolve(result).then(resolve, reject),
  }
  return c
}

describe('SparePartsSuppliersPage', () => {
  beforeEach(() => {
    supabase.from.mockImplementation(() => chain({ data: [yulong], error: null }))
  })

  it('opens the supplier for edit when the card is tapped', async () => {
    render(
      <MemoryRouter>
        <SparePartsSuppliersPage />
      </MemoryRouter>,
    )
    expect(await screen.findByText('Yulong Gattuwala')).toBeInTheDocument()
    expect(screen.queryByText('Edit Parts Supplier')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /open yulong gattuwala details/i }))
    expect(await screen.findByText('Edit Parts Supplier')).toBeInTheDocument()
    expect(screen.getByDisplayValue('Yulong Gattuwala')).toBeInTheDocument()
    expect(screen.getByDisplayValue('Ravi')).toBeInTheDocument()
    expect(screen.getByDisplayValue('9876543210')).toBeInTheDocument()
    expect(screen.getByDisplayValue('09AAAAA0000A1Z5')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /save changes/i })).toBeInTheDocument()
  })

  it('does not open edit when the call button is tapped', async () => {
    render(
      <MemoryRouter>
        <SparePartsSuppliersPage />
      </MemoryRouter>,
    )
    expect(await screen.findByText('Yulong Gattuwala')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /call yulong gattuwala/i }))
    expect(screen.queryByText('Edit Parts Supplier')).not.toBeInTheDocument()
  })

  it('saves edits with an update, not an insert', async () => {
    const update = vi.fn(() => chain({ data: [{ ...yulong, name: 'Yulong Gattuwala' }], error: null }))
    supabase.from.mockImplementation(() => {
      const c = chain({ data: [yulong], error: null })
      c.update = update
      return c
    })
    render(
      <MemoryRouter>
        <SparePartsSuppliersPage />
      </MemoryRouter>,
    )
    fireEvent.click(await screen.findByRole('button', { name: /open yulong gattuwala details/i }))
    fireEvent.click(await screen.findByRole('button', { name: /save changes/i }))
    await waitFor(() => expect(update).toHaveBeenCalled())
    expect(update.mock.calls[0][0]).toMatchObject({
      name: 'Yulong Gattuwala',
      contact_person: 'Ravi',
      phone: '+919876543210',
      category: 'Mechanical',
    })
  })
})
