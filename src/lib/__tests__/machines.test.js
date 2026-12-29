import { describe, it, expect } from 'vitest'
import { usageMachineLabel } from '../machines'

describe('usageMachineLabel', () => {
  it('prefers the joined machines name then the stored machine_name', () => {
    expect(usageMachineLabel({ machines: { name: 'Hammer Mill' }, machine_name: 'old text' })).toBe('Hammer Mill')
    expect(usageMachineLabel({ machines: null, machine_name: 'Crusher' })).toBe('Crusher')
    expect(usageMachineLabel({ machine_name: '  ' })).toBe('')
  })
})
