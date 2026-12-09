import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import DeleteRequestButton from '../DeleteRequestButton'

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({
    employee: { id: 'e1', name: 'Pat', role: 'admin' },
    plant: { id: 'p1', name: 'Prayagraj', org_id: 'o1' },
  }),
}))

vi.mock('../../lib/supabase', () => {
  const supabase = { from: vi.fn() }
  return { supabase }
})

import { supabase } from '../../lib/supabase'

function pendingChain(result) {
  const c = {
    select: vi.fn(() => c),
    eq: vi.fn(() => c),
    maybeSingle: vi.fn(() => Promise.resolve(result)),
    single: vi.fn(() => Promise.resolve({ data: null, error: { code: 'PGRST116', message: 'Cannot coerce' } })),
  }
  return c
}

describe('DeleteRequestButton pending check', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('treats no pending delete_requests row as normal and does not call .single()', async () => {
    const chain = pendingChain({ data: null, error: null })
    supabase.from.mockImplementation((table) => {
      if (table === 'delete_requests') return chain
      return pendingChain({ data: null, error: null })
    })

    render(
      <DeleteRequestButton
        entityType="purchase"
        entityId="pur-1"
        entityLabel="Purchase #8501"
      />
    )

    await waitFor(() => {
      expect(screen.getByText('Request Delete')).toBeInTheDocument()
    })
    expect(supabase.from).toHaveBeenCalledWith('delete_requests')
    expect(chain.maybeSingle).toHaveBeenCalled()
    expect(chain.single).not.toHaveBeenCalled()
  })

  it('shows Deletion Requested when a pending row exists', async () => {
    const chain = pendingChain({
      data: { id: 'dr-1', entity_type: 'purchase', entity_id: 'pur-1', status: 'pending' },
      error: null,
    })
    supabase.from.mockImplementation(() => chain)

    render(
      <DeleteRequestButton
        entityType="purchase"
        entityId="pur-1"
        entityLabel="Purchase #8501"
      />
    )

    await waitFor(() => {
      expect(screen.getByText('Deletion Requested')).toBeInTheDocument()
    })
    expect(chain.maybeSingle).toHaveBeenCalled()
    expect(chain.single).not.toHaveBeenCalled()
  })
})
