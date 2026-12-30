import { describe, it, expect } from 'vitest'
import { DEFAULT_MACHINE_TYPES, DEFAULT_EQUIPMENT_TYPES, listTypeNames } from '../machineTypes'

describe('DEFAULT_MACHINE_TYPES', () => {
  it('restores the six Plant Settings machine categories', () => {
    expect(DEFAULT_MACHINE_TYPES).toEqual([
      'Log Eater', 'Hammer Mill', 'Pellet Machine', 'Mixer', 'Screener', 'Other',
    ])
  })
})

describe('listTypeNames', () => {
  const prayagrajStored = [
    { name: 'Log Eater', is_active: false },
    { name: 'Hammer Mill', is_active: false },
    { name: 'Pellet Machine', is_active: true },
  ]

  it('keeps the full default list even when stored rows are inactive or missing', () => {
    expect(listTypeNames({ defaults: DEFAULT_MACHINE_TYPES, stored: prayagrajStored })).toEqual(DEFAULT_MACHINE_TYPES)
  })

  it('always includes the current machine_type so edit cannot drop it', () => {
    const names = listTypeNames({
      defaults: DEFAULT_MACHINE_TYPES,
      stored: prayagrajStored,
      current: 'Log Eater',
    })
    expect(names).toContain('Log Eater')
    expect(names).toContain('Hammer Mill')
    expect(names).toContain('Pellet Machine')
  })

  it('appends a current type that is not in defaults or stored', () => {
    const names = listTypeNames({
      defaults: DEFAULT_MACHINE_TYPES,
      stored: prayagrajStored,
      current: 'GG/S Line',
    })
    expect(names[names.length - 1]).toBe('GG/S Line')
    expect(names).toEqual([...DEFAULT_MACHINE_TYPES, 'GG/S Line'])
  })

  it('appends active custom stored types and skips inactive customs', () => {
    const names = listTypeNames({
      defaults: DEFAULT_EQUIPMENT_TYPES,
      stored: [
        { name: 'Generator', is_active: true },
        { name: 'Trolley', is_active: true },
        { name: 'Old Pump', is_active: false },
      ],
    })
    expect(names).toContain('Trolley')
    expect(names).not.toContain('Old Pump')
    expect(names).toEqual([...DEFAULT_EQUIPMENT_TYPES, 'Trolley'])
  })

  it('includes an inactive custom type when it is the current value', () => {
    expect(listTypeNames({
      defaults: ['Pellet Machine'],
      stored: [{ name: 'GG/S Line', is_active: false }],
      current: 'GG/S Line',
    })).toEqual(['Pellet Machine', 'GG/S Line'])
  })

  it('ignores blank current and dedupes case-insensitively', () => {
    expect(listTypeNames({
      defaults: ['Pellet Machine'],
      stored: [{ name: 'pellet machine', is_active: true }],
      current: '  ',
    })).toEqual(['Pellet Machine'])
  })
})
