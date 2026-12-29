import { describe, it, expect, vi } from 'vitest'
import { addPlantMachine, findMachineByName, usageMachineLabel } from '../machines'

describe('findMachineByName', () => {
  const list = [{ id: 'm1', name: 'Hammer Mill' }, { id: 'm2', name: 'Log Eater' }]
  it('matches ignoring case and extra spaces', () => {
    expect(findMachineByName(list, '  hammer mill ')).toEqual(list[0])
  })
  it('returns null when nothing matches', () => {
    expect(findMachineByName(list, 'Crusher')).toBeNull()
    expect(findMachineByName(list, '')).toBeNull()
  })
})

describe('usageMachineLabel', () => {
  it('prefers the joined machines name then the stored machine_name', () => {
    expect(usageMachineLabel({ machines: { name: 'Hammer Mill' }, machine_name: 'old text' })).toBe('Hammer Mill')
    expect(usageMachineLabel({ machines: null, machine_name: 'Crusher' })).toBe('Crusher')
    expect(usageMachineLabel({ machine_name: '  ' })).toBe('')
  })
})

describe('addPlantMachine', () => {
  it('inserts into the plant machines table and returns the new row', async () => {
    const single = vi.fn(() => Promise.resolve({ data: { id: 'm9', name: 'Crusher' }, error: null }))
    const select = vi.fn(() => ({ single }))
    const insert = vi.fn(() => ({ select }))
    const client = { from: vi.fn(() => ({ insert, select, single })) }
    const row = await addPlantMachine(client, { plantId: 'p1', name: ' Crusher ', sortOrder: 3 })
    expect(client.from).toHaveBeenCalledWith('machines')
    expect(insert).toHaveBeenCalledWith({
      plant_id: 'p1',
      name: 'Crusher',
      is_active: true,
      sort_order: 3,
    })
    expect(row).toEqual({ id: 'm9', name: 'Crusher' })
  })

  it('rejects a blank name without inserting', async () => {
    const client = { from: vi.fn() }
    await expect(addPlantMachine(client, { plantId: 'p1', name: '  ' })).rejects.toThrow(/name is required/i)
    expect(client.from).not.toHaveBeenCalled()
  })
})
