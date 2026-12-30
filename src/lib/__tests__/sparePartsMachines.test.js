import { describe, it, expect, vi } from 'vitest'
import {
  parseExpectedLifeHours,
  mergeMachineIds,
  orderMachinesForUsage,
  usagePreselectMachineId,
  savePartMachines,
} from '../sparePartsMachines'

function chain(result = { data: null, error: null }) {
  const c = {
    select: vi.fn(() => c),
    insert: vi.fn(() => c),
    update: vi.fn(() => c),
    delete: vi.fn(() => c),
    eq: vi.fn(() => c),
    maybeSingle: vi.fn(() => Promise.resolve(result)),
    then: (resolve, reject) => Promise.resolve(result).then(resolve, reject),
  }
  return c
}

describe('parseExpectedLifeHours', () => {
  it('treats empty as unset', () => {
    expect(parseExpectedLifeHours('')).toEqual({ hours: null, error: null })
    expect(parseExpectedLifeHours('  ')).toEqual({ hours: null, error: null })
    expect(parseExpectedLifeHours(null)).toEqual({ hours: null, error: null })
  })

  it('accepts a positive number', () => {
    expect(parseExpectedLifeHours('2000')).toEqual({ hours: 2000, error: null })
    expect(parseExpectedLifeHours(' 12.5 ')).toEqual({ hours: 12.5, error: null })
  })

  it('rejects zero, negative, and non-numeric', () => {
    expect(parseExpectedLifeHours('0').error).toMatch(/positive number/i)
    expect(parseExpectedLifeHours('-8').error).toMatch(/positive number/i)
    expect(parseExpectedLifeHours('abc').error).toMatch(/positive number/i)
  })
})

describe('machine attribution helpers', () => {
  it('merges default_machine_id into the join-table set', () => {
    expect(mergeMachineIds(['a', 'b'], 'c')).toEqual(['a', 'b', 'c'])
    expect(mergeMachineIds(['a'], 'a')).toEqual(['a'])
    expect(mergeMachineIds([], null)).toEqual([])
  })

  it('lists attributed machines first for usage', () => {
    const machines = [
      { id: 'm1', name: 'Hammer Mill' },
      { id: 'm2', name: 'Log Eater' },
      { id: 'm3', name: 'Pellet Mill' },
    ]
    expect(orderMachinesForUsage(machines, ['m3', 'm1']).map(m => m.id)).toEqual(['m1', 'm3', 'm2'])
  })

  it('preselects only when the part has exactly one machine', () => {
    expect(usagePreselectMachineId(['m1'])).toBe('m1')
    expect(usagePreselectMachineId(['m1', 'm2'])).toBe('')
    expect(usagePreselectMachineId([])).toBe('')
  })
})

describe('savePartMachines', () => {
  it('does not insert a plant_config row when attributing one machine to a new part', async () => {
    const configInsert = vi.fn(() => chain({ data: null, error: null }))
    const machineInsert = vi.fn(() => chain({ data: [], error: null }))
    const client = {
      from: vi.fn((table) => {
        const c = chain({ data: null, error: null })
        if (table === 'spare_parts_plant_machines') {
          c.insert = machineInsert
          return c
        }
        if (table === 'spare_parts_plant_config') {
          c.insert = configInsert
          c.maybeSingle = vi.fn(() => Promise.resolve({ data: null, error: null }))
          return c
        }
        return c
      }),
    }
    await savePartMachines(client, {
      orgId: 'org1',
      plantId: 'p1',
      partId: 'part1',
      machineIds: ['m1'],
    })
    expect(machineInsert).toHaveBeenCalled()
    expect(configInsert).not.toHaveBeenCalled()
  })

  it('updates default_machine_id on an existing min-stock row only', async () => {
    const configUpdate = vi.fn(() => chain({ data: null, error: null }))
    const client = {
      from: vi.fn((table) => {
        const c = chain({ data: { id: 'cfg1', min_stock_level: 5 }, error: null })
        if (table === 'spare_parts_plant_config') {
          c.update = configUpdate
          c.maybeSingle = vi.fn(() => Promise.resolve({
            data: { id: 'cfg1', min_stock_level: 5 },
            error: null,
          }))
          return c
        }
        return c
      }),
    }
    await savePartMachines(client, {
      orgId: 'org1',
      plantId: 'p1',
      partId: 'part1',
      machineIds: ['m1'],
    })
    expect(configUpdate).toHaveBeenCalledWith({ default_machine_id: 'm1' })
  })
})
