import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, act } from '@testing-library/react'
import { ToastProvider, useToast } from '../Toast'

function TestConsumer() {
  const { showToast } = useToast()
  return (
    <button onClick={() => showToast('Test message', 'success')}>
      Show Toast
    </button>
  )
}

describe('ToastProvider', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('does not render any alert initially', () => {
    render(<ToastProvider><div /></ToastProvider>)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('shows toast with message when showToast is called', () => {
    render(<ToastProvider><TestConsumer /></ToastProvider>)
    act(() => {
      screen.getByText('Show Toast').click()
    })
    expect(screen.getByRole('alert')).toBeInTheDocument()
    expect(screen.getByText('Test message')).toBeInTheDocument()
  })

  it('auto-dismisses after 2500ms', () => {
    render(<ToastProvider><TestConsumer /></ToastProvider>)
    act(() => {
      screen.getByText('Show Toast').click()
    })
    expect(screen.getByRole('alert')).toBeInTheDocument()

    act(() => {
      vi.advanceTimersByTime(2500)
    })
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('shows toast for error type', () => {
    function ErrorConsumer() {
      const { showToast } = useToast()
      return <button onClick={() => showToast('Error!', 'error')}>Trigger</button>
    }

    render(<ToastProvider><ErrorConsumer /></ToastProvider>)
    act(() => {
      screen.getByText('Trigger').click()
    })
    expect(screen.getByText('Error!')).toBeInTheDocument()
  })

  it('runs onClick when a tappable toast is pressed', () => {
    const onClick = vi.fn()
    function ActionConsumer() {
      const { showToast } = useToast()
      return (
        <button onClick={() => showToast('Serial No 6353 is already entered. Tap to open it.', 'error', { onClick, duration: 8000 })}>
          Trigger
        </button>
      )
    }

    render(<ToastProvider><ActionConsumer /></ToastProvider>)
    act(() => {
      screen.getByText('Trigger').click()
    })
    expect(screen.getByRole('button', { name: /tap to open it/i })).toBeInTheDocument()
    act(() => {
      screen.getByRole('button', { name: /tap to open it/i }).click()
    })
    expect(onClick).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('keeps a tappable toast visible past the default 2500ms', () => {
    function ActionConsumer() {
      const { showToast } = useToast()
      return (
        <button onClick={() => showToast('Tap me', 'error', { onClick: () => {}, duration: 8000 })}>
          Trigger
        </button>
      )
    }

    render(<ToastProvider><ActionConsumer /></ToastProvider>)
    act(() => {
      screen.getByText('Trigger').click()
    })
    act(() => {
      vi.advanceTimersByTime(2500)
    })
    expect(screen.getByText('Tap me')).toBeInTheDocument()
    act(() => {
      vi.advanceTimersByTime(5500)
    })
    expect(screen.queryByText('Tap me')).not.toBeInTheDocument()
  })
})
