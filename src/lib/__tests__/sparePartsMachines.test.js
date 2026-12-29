import { describe, it, expect } from 'vitest'
import {
  parseExpectedLifeHours,
  mergeMachineIds,
  orderMachinesForUsage,
  usagePreselectMachineId,
} from '../sparePartsMachines'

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
