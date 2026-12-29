import { describe, it, expect } from 'vitest'
import { catalogMatchScore, bestCatalogMatch, normalizeCatalogName } from '../matchCatalog'

describe('matchCatalog', () => {
  it('normalizes punctuation and case', () => {
    expect(normalizeCatalogName('Yulong-Gattuwala')).toBe('yulong gattuwala')
  })

  it('scores exact and contained names high', () => {
    expect(catalogMatchScore('Yulong Gattuwala', 'YULONG GATTUWALA')).toBe(1)
    expect(catalogMatchScore('Yulong', 'Yulong Gattuwala Pvt Ltd')).toBeGreaterThan(0.8)
  })

  it('picks the best supplier / part without inventing a match', () => {
    const suppliers = [
      { id: 'a', name: 'Rajesh Electricals' },
      { id: 'b', name: 'Yulong Gattuwala' },
    ]
    expect(bestCatalogMatch('YULONG GATTUWALA', suppliers, s => s.name).id).toBe('b')
    expect(bestCatalogMatch('dust bag', [
      { id: '1', name: 'Dust Bag', part_number: 'DB-1' },
      { id: '2', name: 'Oil Seal' },
    ], p => [p.name, p.part_number]).id).toBe('1')
    expect(bestCatalogMatch('zzzz no such part', [{ id: '1', name: 'Bearing 6205' }], p => p.name)).toBeNull()
  })
})
