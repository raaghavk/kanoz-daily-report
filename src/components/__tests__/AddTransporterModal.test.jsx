import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { OWNER_PHONE_REQUIRED, OWNER_PHONE_DUMMY, OWNER_PHONE_INVALID } from '../../lib/indianMobile'

vi.mock('../../components/Toast', () => ({
  showToast: vi.fn(),
}))

vi.mock('../../lib/supabase', () => {
  const supabase = { from: vi.fn() }
  return { supabase }
})

import { supabase } from '../../lib/supabase'
import { showToast } from '../Toast'
import AddTransporterModal from '../AddTransporterModal'

function chain(result) {
  const c = {
    select: vi.fn(() => c),
    insert: vi.fn(() => c),
    eq: vi.fn(() => c),
    maybeSingle: vi.fn(() => Promise.resolve(result)),
    then: (resolve, reject) => Promise.resolve(result).then(resolve, reject),
  }
  return c
}

function fillNameAndPhone(phone) {
  fireEvent.change(screen.getByPlaceholderText('e.g., Umesh Yadav'), { target: { value: 'Umesh Yadav' } })
  fireEvent.change(screen.getByLabelText('Vehicle owner phone'), { target: { value: phone } })
}

describe('AddTransporterModal owner phone', () => {
  beforeEach(() => {
    showToast.mockReset()
    supabase.from.mockReset()
  })

  it('does not insert when the owner phone is missing', () => {
    render(<AddTransporterModal isOpen onClose={() => {}} orgId="org1" onAdded={() => {}} />)
    fireEvent.change(screen.getByPlaceholderText('e.g., Umesh Yadav'), { target: { value: 'Umesh Yadav' } })
    fireEvent.click(screen.getByRole('button', { name: /add transporter/i }))
    expect(showToast).toHaveBeenCalledWith(OWNER_PHONE_REQUIRED, 'error')
    expect(supabase.from).not.toHaveBeenCalled()
  })

  it('rejects dummy numbers like 1234567890 and 9999999', () => {
    render(<AddTransporterModal isOpen onClose={() => {}} orgId="org1" onAdded={() => {}} />)
    fillNameAndPhone('1234567890')
    fireEvent.click(screen.getByRole('button', { name: /add transporter/i }))
    expect(showToast).toHaveBeenCalledWith(OWNER_PHONE_DUMMY, 'error')
    expect(supabase.from).not.toHaveBeenCalled()

    showToast.mockClear()
    fillNameAndPhone('9999999')
    fireEvent.click(screen.getByRole('button', { name: /add transporter/i }))
    expect(showToast).toHaveBeenCalledWith(OWNER_PHONE_INVALID, 'error')
    expect(supabase.from).not.toHaveBeenCalled()
  })

  it('inserts a real 10-digit mobile as +91…', async () => {
    const insert = vi.fn(() => chain({ data: [{ id: 't1', name: 'Umesh Yadav', phone: '+918858092006' }], error: null }))
    supabase.from.mockImplementation(() => {
      const c = chain({ data: null, error: null })
      c.insert = insert
      return c
    })
    const onAdded = vi.fn()
    render(<AddTransporterModal isOpen onClose={() => {}} orgId="org1" onAdded={onAdded} />)
    fillNameAndPhone('8858092006')
    fireEvent.click(screen.getByRole('button', { name: /add transporter/i }))

    await waitFor(() => expect(insert).toHaveBeenCalled())
    expect(insert.mock.calls[0][0][0].phone).toBe('+918858092006')
    expect(showToast).toHaveBeenCalledWith('Transporter added', 'success')
  })
})
