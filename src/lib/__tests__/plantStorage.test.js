import { describe, it, expect, beforeEach } from 'vitest'
import { activePlantStorageKey, readSavedPlantId, writeSavedPlantId } from '../plantStorage'

describe('plantStorage', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('keys the saved plant by user id', () => {
    expect(activePlantStorageKey('u1')).toBe('kanoz:activePlantId:u1')
    expect(activePlantStorageKey('u2')).toBe('kanoz:activePlantId:u2')
  })

  it('round-trips a plant id for one user without leaking to another', () => {
    writeSavedPlantId('u1', 'plant-gopalganj')
    writeSavedPlantId('u2', 'plant-prayagraj')
    expect(readSavedPlantId('u1')).toBe('plant-gopalganj')
    expect(readSavedPlantId('u2')).toBe('plant-prayagraj')
  })

  it('returns null when user id is missing or nothing is stored', () => {
    expect(readSavedPlantId(null)).toBeNull()
    expect(readSavedPlantId('u1')).toBeNull()
  })

  it('ignores writes with no user or plant id', () => {
    writeSavedPlantId('', 'p1')
    writeSavedPlantId('u1', '')
    expect(localStorage.length).toBe(0)
  })
})
