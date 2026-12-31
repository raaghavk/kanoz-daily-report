import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import VoiceReportModal from '../VoiceReportModal'

const sessionImpl = {
  startListening: async () => { throw new Error('not in test') },
  stopListening: async () => '',
  dispose() {},
}

vi.mock('../../../lib/voiceReport/tinyasrClient', () => ({
  TinyAsrSession: class {
    constructor(hooks) { this.hooks = hooks }
    async startListening() { return sessionImpl.startListening(this.hooks) }
    async stopListening() { return sessionImpl.stopListening() }
    dispose() { sessionImpl.dispose() }
  },
}))

vi.mock('../../../lib/voiceReport/voiceAppCache', () => ({
  precacheVoiceAppChunks: vi.fn(async () => ({ cached: 0, skipped: true })),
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
  afterEach(() => {
    vi.clearAllMocks()
    sessionImpl.startListening = async () => { throw new Error('not in test') }
    sessionImpl.stopListening = async () => ''
  })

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

  it('keeps the error screen if a throttled status tick arrives late', async () => {
    sessionImpl.startListening = async (hooks) => {
      hooks.onStatus({ phase: 'downloading', label: 'Downloading…', loaded: 1, total: 10 })
      throw new Error('engine failed')
    }
    render(
      <VoiceReportModal reportData={report} routes={[]} onApply={() => {}} onClose={() => {}} />,
    )
    fireEvent.click(screen.getByLabelText(/start listening/i))
    const alert = await waitFor(() => screen.getByRole('alert'))
    expect(alert).toHaveTextContent(/engine failed|not in test|Voice error|manually/i)
    await new Promise(r => setTimeout(r, 280))
    expect(screen.getByRole('alert')).toBeInTheDocument()
    expect(screen.queryByText(/Downloading/i)).not.toBeInTheDocument()
  })
})
