import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import VoiceReportModal from '../VoiceReportModal'

vi.mock('../../../lib/voiceReport/tinyasrClient', () => ({
  TinyAsrSession: class {
    async startListening() { throw new Error('not in test') }
    async stopListening() { return '' }
    dispose() {}
  },
}))

const report = {
  shift: 'A',
  machines: [],
  production: [],
  rawMaterials: [],
  diesel: [],
  pelletStock: [],
  issues: [],
}

describe('VoiceReportModal', () => {
  afterEach(() => vi.clearAllMocks())

  it('shows idle Hindi prompt and a start button', () => {
    render(
      <VoiceReportModal
        reportData={report}
        routes={[]}
        onApply={() => {}}
        onClose={() => {}}
      />,
    )
    expect(screen.getByRole('dialog', { name: /hindi voice input/i })).toBeInTheDocument()
    expect(screen.getByLabelText(/start listening/i)).toBeInTheDocument()
    expect(screen.getByText(/nothing is saved until you submit/i)).toBeInTheDocument()
  })

  it('calls onClose from the type-manually path after a support error', async () => {
    const onClose = vi.fn()
    render(
      <VoiceReportModal reportData={report} routes={[]} onApply={() => {}} onClose={onClose} />,
    )
    fireEvent.click(screen.getByLabelText(/start listening/i))
    const alert = await waitFor(() => screen.getByRole('alert'))
    expect(alert.textContent.length).toBeGreaterThan(0)
    fireEvent.click(screen.getByText(/type manually/i))
    expect(onClose).toHaveBeenCalled()
  })
})
