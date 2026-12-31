import { describe, it, expect } from 'vitest'
import { parseVoiceReport } from '../parseVoiceReport'
import { createVoiceDraft, applyVoiceDraft } from '../applyVoicePatch'

const CTX = {
  machines: [
    { id: 'm-hammer', name: 'Hammer Mill', machine_type: 'Hammer Mill', did_not_run: true, from_time: '', to_time: '', breakdown_hrs: 0, production_hours: 0, total_hours: 0 },
  ],
  rawMaterials: [
    { id: 'rm-husk', name: 'Husk', opening: 5000, purchased: 0, used: 0, closing: 5000 },
  ],
  equipment: [
    { id: 'eq-gen', equipment_name: 'Generator', opening: 100, added: 0, used: 0, hours: 0 },
  ],
}

function blankReport() {
  return {
    shift: 'A',
    start_time: '08:00',
    end_time: '20:00',
    start_power_reading: 0,
    end_power_reading: 0,
    machines: CTX.machines.map(m => ({ ...m })),
    production: [],
    rawMaterials: CTX.rawMaterials.map(r => ({ ...r })),
    processing: [],
    diesel: [{ id: 'eq-gen', equipment_name: 'Generator', opening: 100, added: 0, used: 0, hours: 0, closing: 100 }],
    pelletStock: [],
    issues: [],
    handover_notes: '',
    remarks: '',
  }
}

describe('createVoiceDraft / applyVoiceDraft', () => {
  it('fills empty machine hours and production without a conflict', () => {
    const parsed = parseVoiceReport('दिन शिफ्ट। हैमर मिल 10 घंटे चला। उत्पादन 12.5 टन।', CTX)
    const draft = createVoiceDraft(blankReport(), parsed)
    const hourRow = draft.rows.find(r => r.kind === 'machine-hours')
    const prodRow = draft.rows.find(r => r.kind === 'production')
    expect(hourRow.conflict).toBe(false)
    expect(hourRow.apply).toBe(true)
    expect(prodRow.apply).toBe(true)

    const next = applyVoiceDraft(blankReport(), draft)
    expect(next.machines[0].did_not_run).toBe(false)
    expect(next.machines[0].from_time).toBe('08:00')
    expect(next.production[0].quantity).toBe(12.5)
  })

  it('does not overwrite a typed field unless the user confirms', () => {
    const current = blankReport()
    current.machines[0] = {
      ...current.machines[0],
      did_not_run: false,
      from_time: '09:00',
      to_time: '18:00',
      total_hours: 9,
      production_hours: 9,
    }
    current.production = [{ id: 1, machine_id: 'm-hammer', quantity: '8', mix_usages: [] }]

    const parsed = parseVoiceReport('हैमर मिल 12 घंटे चला। उत्पादन 20 टन।', CTX)
    const draft = createVoiceDraft(current, parsed)
    const hourRow = draft.rows.find(r => r.kind === 'machine-hours')
    const prodRow = draft.rows.find(r => r.kind === 'production')
    expect(hourRow.conflict).toBe(true)
    expect(hourRow.apply).toBe(false)
    expect(prodRow.conflict).toBe(true)
    expect(prodRow.apply).toBe(false)

    const skipped = applyVoiceDraft(current, draft)
    expect(skipped.machines[0].from_time).toBe('09:00')
    expect(skipped.production[0].quantity).toBe('8')

    hourRow.apply = true
    prodRow.apply = true
    const replaced = applyVoiceDraft(current, draft)
    expect(replaced.machines[0].from_time).toBe('08:00')
    expect(replaced.production[0].quantity).toBe(20)
  })

  it('appends issues without touching existing ones', () => {
    const current = blankReport()
    current.issues = [{ id: 1, type: 'Weather', description: 'rain', severity: 'low', photo_url: null, machine_id: null }]
    const parsed = parseVoiceReport('इश्यू है कि ड्रायर खराब हो गया', {
      machines: [{ id: 'm-dryer', name: 'Dryer' }],
    })
    const draft = createVoiceDraft(current, parsed)
    const issueRow = draft.rows.find(r => r.kind === 'issue')
    expect(issueRow.conflict).toBe(false)
    const next = applyVoiceDraft(current, draft)
    expect(next.issues).toHaveLength(2)
    expect(next.issues[0].description).toBe('rain')
    expect(next.issues[1].type).toBe('Machine')
  })

  it('does not mutate the original report object', () => {
    const current = blankReport()
    const parsed = parseVoiceReport('उत्पादन 5 टन', CTX)
    const draft = createVoiceDraft(current, parsed)
    applyVoiceDraft(current, draft)
    expect(current.production).toEqual([])
  })

  it('treats numeric 0 power readings as empty, but typed string 0 as a conflict', () => {
    const parsed = parseVoiceReport('बिजली मीटर शुरू चार हजार अंत चार हजार पाँच सौ', CTX)
    const untouched = createVoiceDraft(blankReport(), parsed)
    expect(untouched.rows.find(r => r.id === 'start_power_reading').conflict).toBe(false)
    expect(untouched.rows.find(r => r.id === 'start_power_reading').apply).toBe(true)

    const typedZero = blankReport()
    typedZero.start_power_reading = '0'
    typedZero.end_power_reading = '0'
    const draft = createVoiceDraft(typedZero, parsed)
    expect(draft.rows.find(r => r.id === 'start_power_reading').conflict).toBe(true)
    expect(draft.rows.find(r => r.id === 'start_power_reading').apply).toBe(false)
  })

  it('treats numeric 0 production as a conflict, not an empty default', () => {
    const current = blankReport()
    current.production = [{ id: 1, machine_id: 'm-hammer', quantity: 0, mix_usages: [] }]
    const parsed = parseVoiceReport('उत्पादन 12.5 टन', CTX)
    const draft = createVoiceDraft(current, parsed)
    const prodRow = draft.rows.find(r => r.kind === 'production')
    expect(prodRow.conflict).toBe(true)
    expect(prodRow.apply).toBe(false)
  })

  it('treats a machine with only breakdown hours entered as a conflict', () => {
    const current = blankReport()
    current.machines[0] = {
      ...current.machines[0],
      did_not_run: true,
      from_time: '',
      to_time: '',
      total_hours: 0,
      production_hours: 0,
      breakdown_hrs: 1.5,
    }
    const parsed = parseVoiceReport('हैमर मिल 10 घंटे चला', CTX)
    const draft = createVoiceDraft(current, parsed)
    const hourRow = draft.rows.find(r => r.kind === 'machine-hours')
    expect(hourRow.conflict).toBe(true)
    expect(hourRow.apply).toBe(false)
  })
})
