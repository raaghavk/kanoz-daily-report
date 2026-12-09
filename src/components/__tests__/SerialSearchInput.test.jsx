import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { useState } from 'react'
import SerialSearchInput from '../SerialSearchInput'

function Harness() {
  const [value, setValue] = useState('')
  const [tick, setTick] = useState(0)
  return (
    <div>
      <button type="button" onClick={() => setTick(t => t + 1)}>rerender {tick}</button>
      <SerialSearchInput value={value} onChange={setValue} />
    </div>
  )
}

describe('SerialSearchInput', () => {
  it('is a module-level input that stays mounted across parent rerenders', () => {
    render(<Harness />)
    const input = screen.getByRole('searchbox', { name: /search by serial number/i })
    fireEvent.change(input, { target: { value: '6353' } })
    expect(input).toHaveValue('6353')
    fireEvent.click(screen.getByRole('button', { name: /rerender/i }))
    expect(screen.getByRole('searchbox', { name: /search by serial number/i })).toBe(input)
    expect(input).toHaveValue('6353')
  })

  it('shows that results ignore the date range while a serial is entered', () => {
    const onChange = vi.fn()
    const { rerender } = render(<SerialSearchInput value="" onChange={onChange} />)
    expect(screen.queryByText(/ignore the date range/i)).not.toBeInTheDocument()
    rerender(<SerialSearchInput value="6353" onChange={onChange} />)
    expect(screen.getByText(/ignore the date range/i)).toBeInTheDocument()
  })
})
