import { describe, it, expect } from 'vitest'
import { parseVoiceReport } from '../parseVoiceReport'

const CTX = {
  machines: [
    { id: 'm-hammer', name: 'Hammer Mill', machine_type: 'Hammer Mill' },
    { id: 'm-log', name: 'Log Eater', machine_type: 'Log Eater' },
    { id: 'm-dryer', name: 'Dryer', machine_type: 'Dryer' },
  ],
  rawMaterials: [
    { id: 'rm-husk', name: 'Husk' },
    { id: 'rm-dust', name: 'Saw Dust' },
    { id: 'rm-log', name: 'Wood Log' },
  ],
  pelletStock: [
    { id: 'p-sample', name: 'Sample' },
  ],
  equipment: [
    { id: 'eq-gen', equipment_name: 'Generator', equipment_type: 'generator' },
    { id: 'eq-loader', equipment_name: 'Loader', equipment_type: 'loader' },
  ],
  processRoutes: [
    {
      id: 'rt-log',
      name: 'Log to Dust',
      input_material_name: 'Wood Log',
      output_material_name: 'Saw Dust',
    },
  ],
}

describe('parseVoiceReport', () => {
  it('returns empty fields for blank transcript', () => {
    expect(parseVoiceReport('', CTX).fields).toEqual({})
    expect(parseVoiceReport('   ').fields).toEqual({})
  })

  it('parses a Hindi day-shift sentence with mill hours and production', () => {
    const text = 'आज दिन शिफ्ट है। हैमर मिल साढ़े बारह घंटे चला। उत्पादन बारह दशमलव पांच टन।'
    const { fields } = parseVoiceReport(text, CTX)
    expect(fields.shift).toBe('A')
    expect(fields.machines).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: 'm-hammer', hours: 12.5, did_not_run: false }),
      ]),
    )
    expect(fields.production[0].quantity).toBe(12.5)
    expect(fields.production[0].machine_id).toBe('m-hammer')
  })

  it('parses a night-shift Hinglish sentence with diesel, breakdown and production', () => {
    const text = 'नाइट शिफ्ट। पेलेट प्रोडक्शन पचास टन। डीजल अस्सी लीटर यूज हुआ। मशीन ब्रेकडाउन दो घंटे। हैमर मिल चली।'
    const { fields } = parseVoiceReport(text, CTX)
    expect(fields.shift).toBe('B')
    expect(fields.production[0].quantity).toBe(50)
    expect(fields.diesel[0].id).toBe('eq-gen')
    expect(fields.diesel[0].used).toBe(80)
    expect(fields.machines.some(m => m.breakdown_hrs === 2)).toBe(true)
  })

  it('parses husk kg used and power meter readings', () => {
    const text = 'हस्क दो सौ किलो यूज किया। बिजली मीटर शुरू चार हजार पांच सौ अंत चार हजार आठ सौ।'
    const { fields } = parseVoiceReport(text, CTX)
    expect(fields.rawMaterials).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: 'rm-husk', used: 200 }),
      ]),
    )
    expect(fields.start_power_reading).toBe(4500)
    expect(fields.end_power_reading).toBe(4800)
  })

  it('parses Devanagari material name with quantity in any order', () => {
    const { fields } = parseVoiceReport('भूसा 1200 किलो इस्तेमाल हुआ', CTX)
    expect(fields.rawMaterials).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: 'rm-husk', used: 1200 }),
      ]),
    )
  })

  it('parses Devanagari digits with attached किलो', () => {
    const { fields } = parseVoiceReport('भूसा १२००किलो इस्तेमाल हुआ', CTX)
    expect(fields.rawMaterials[0].used).toBe(1200)
  })

  it('parses machine time range and a machine issue', () => {
    const text = 'लॉग ईटर 8 से 20 चला। इश्यू है कि ड्रायर खराब हो गया।'
    const { fields } = parseVoiceReport(text, CTX)
    const log = fields.machines.find(m => m.id === 'm-log')
    expect(log.from_time).toBe('08:00')
    expect(log.to_time).toBe('20:00')
    expect(fields.issues[0].type).toBe('Machine')
    expect(fields.issues[0].description).toContain('ड्रायर')
  })

  it('parses generator diesel added and hours', () => {
    const text = 'जेनरेटर ने छह घंटे चला, डीजल चालीस लीटर डाला।'
    const { fields } = parseVoiceReport(text, CTX)
    expect(fields.diesel[0].id).toBe('eq-gen')
    expect(fields.diesel[0].added).toBe(40)
    expect(fields.diesel[0].hours).toBe(6)
  })

  it('does not steal mill hours for the generator', () => {
    const text = 'हैमर मिल साढ़े बारह घंटे चला। जेनरेटर ने छह घंटे चला, डीजल चालीस लीटर डाला।'
    const { fields } = parseVoiceReport(text, CTX)
    expect(fields.machines.find(m => m.id === 'm-hammer').hours).toBe(12.5)
    expect(fields.diesel[0].hours).toBe(6)
    expect(fields.diesel[0].added).toBe(40)
  })

  it('does not assign mill hours when diesel clause has only litres', () => {
    const text = 'हैमर मिल आठ घंटे चला। डीजल चालीस लीटर यूज हुआ।'
    const { fields } = parseVoiceReport(text, CTX)
    expect(fields.machines[0].hours).toBe(8)
    expect(fields.diesel[0].used).toBe(40)
    expect(fields.diesel[0].hours).toBeUndefined()
  })

  it('binds hours per Devanagari machine in the same clause', () => {
    const text = 'हैमर मिल आठ घंटे चला और ड्रायर तीन घंटे चला।'
    const { fields } = parseVoiceReport(text, CTX)
    expect(fields.machines.find(m => m.id === 'm-hammer').hours).toBe(8)
    expect(fields.machines.find(m => m.id === 'm-dryer').hours).toBe(3)
  })

  it('binds per-machine hours without a conjunction', () => {
    const { fields } = parseVoiceReport('हैमर मिल आठ घंटे ड्रायर तीन घंटे', CTX)
    expect(fields.machines.find(m => m.id === 'm-hammer').hours).toBe(8)
    expect(fields.machines.find(m => m.id === 'm-dryer').hours).toBe(3)
  })

  it('parses quantity before the Devanagari material name', () => {
    const { fields } = parseVoiceReport('1200 किलो भूसा इस्तेमाल हुआ', CTX)
    expect(fields.rawMaterials[0].used).toBe(1200)
  })

  it('does not give generator the mill hours in one unpunctuated sentence', () => {
    const text = 'हैमर मिल साढ़े बारह घंटे चला जेनरेटर डीजल चालीस लीटर डाला'
    const { fields } = parseVoiceReport(text, CTX)
    expect(fields.machines.find(m => m.id === 'm-hammer').hours).toBe(12.5)
    expect(fields.diesel[0].added).toBe(40)
    expect(fields.diesel[0].hours).toBeUndefined()
  })

  it('matches ASR fuzzy machine names like हैमा मिल', () => {
    const { fields } = parseVoiceReport('हैमा मिल आठ घंटे चला', CTX)
    expect(fields.machines).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: 'm-hammer', hours: 8 }),
      ]),
    )
  })

  it('uses word-boundary shift matching — डेढ़ is not shift A', () => {
    const { fields } = parseVoiceReport('डेढ़ घंटे हैमर मिल चला', CTX)
    expect(fields.shift).toBeUndefined()
    expect(fields.machines[0].hours).toBe(1.5)
  })

  it('does not treat yesterday as day shift', () => {
    const { fields } = parseVoiceReport('yesterday production 3 ton', CTX)
    expect(fields.shift).toBeUndefined()
    expect(fields.production[0].quantity).toBe(3)
  })

  it('parses दिन की शिफ्ट, डे शिफ्ट, A shift, and ए शिफ्ट as shift A', () => {
    expect(parseVoiceReport('दिन की शिफ्ट', CTX).fields.shift).toBe('A')
    expect(parseVoiceReport('डे शिफ्ट', CTX).fields.shift).toBe('A')
    expect(parseVoiceReport('A shift', CTX).fields.shift).toBe('A')
    expect(parseVoiceReport('ए शिफ्ट', CTX).fields.shift).toBe('A')
  })

  it('lets a later day phrase override an earlier night one', () => {
    expect(parseVoiceReport('रात शिफ्ट फिर दिन की शिफ्ट', CTX).fields.shift).toBe('A')
    expect(parseVoiceReport('दिन की शिफ्ट फिर रात शिफ्ट', CTX).fields.shift).toBe('B')
  })

  it('ignores negated breakdown', () => {
    const { fields } = parseVoiceReport('ब्रेकडाउन नहीं हुआ। हैमर मिल आठ घंटे चला।', CTX)
    expect(fields.issues).toBeUndefined()
    expect(fields.machines[0].hours).toBe(8)
  })

  it('scopes negation to its clause and attaches the machine on खराब', () => {
    const { fields } = parseVoiceReport('ब्रेकडाउन नहीं हुआ। ड्रायर खराब हो गया।', CTX)
    expect(fields.issues).toHaveLength(1)
    expect(fields.issues[0].type).toBe('Machine')
    expect(fields.issues[0].machine_id).toBe('m-dryer')
  })

  it('ignores कोई ब्रेकडाउन नहीं and English no breakdown', () => {
    expect(parseVoiceReport('कोई ब्रेकडाउन नहीं हुआ', CTX).fields.issues).toBeUndefined()
    expect(parseVoiceReport('no breakdown today', CTX).fields.issues).toBeUndefined()
    expect(parseVoiceReport('breakdown not happened', CTX).fields.issues).toBeUndefined()
  })

  it('parses digits 12.5 MT production in English', () => {
    const text = 'Day shift. Hammer mill ran 10 hours. Production 12.5 ton pellets.'
    const { fields } = parseVoiceReport(text, CTX)
    expect(fields.shift).toBe('A')
    expect(fields.machines[0].hours).toBe(10)
    expect(fields.production[0].quantity).toBe(12.5)
  })

  it('parses English number words with units', () => {
    expect(parseVoiceReport('production fifty five ton', CTX).fields.production[0].quantity).toBe(55)
    expect(parseVoiceReport('production three ton', CTX).fields.production[0].quantity).toBe(3)
    expect(parseVoiceReport('husk 1200kg used', CTX).fields.rawMaterials[0].used).toBe(1200)
    expect(parseVoiceReport('production 50ton', CTX).fields.production[0].quantity).toBe(50)
  })

  it('leaves unmatched fields empty — does not invent production', () => {
    const { fields } = parseVoiceReport('आज मौसम अच्छा है', CTX)
    expect(fields.production).toBeUndefined()
    expect(fields.shift).toBeUndefined()
    expect(fields.rawMaterials).toBeUndefined()
    expect(fields.diesel).toBeUndefined()
  })

  it('converts tons of husk into kg', () => {
    const { fields } = parseVoiceReport('husk 2 टन used', CTX)
    expect(fields.rawMaterials[0].used).toBe(2000)
  })

  it('does not require catalog hits to parse shift alone', () => {
    const { fields } = parseVoiceReport('रात शिफ्ट')
    expect(fields.shift).toBe('B')
    expect(fields.machines).toBeUndefined()
  })
})
