import { describe, it, expect, vi } from 'vitest'
import { groupPurchasesByBill, billGroupTotal, purchaseBillKey, loadPurchaseBill } from '../sparePartsPurchases'

describe('groupPurchasesByBill', () => {
  it('keeps legacy single-row purchases as their own bill', () => {
    const groups = groupPurchasesByBill([
      { id: 'a', bill_group_id: null, quantity: 1, rate_per_unit: 10, gst_percent: 0, spare_parts: { name: 'Seal' } },
    ])
    expect(groups).toHaveLength(1)
    expect(groups[0].lines).toHaveLength(1)
  })

  it('groups rows that share a bill_group_id and totals lines plus freight once', () => {
    const groups = groupPurchasesByBill([
      { id: '1', bill_group_id: 'g1', quantity: 2, rate_per_unit: 100, gst_percent: 0, freight_amount: 50, spare_parts: { name: 'Bag' } },
      { id: '2', bill_group_id: 'g1', quantity: 1, rate_per_unit: 40, gst_percent: 0, freight_amount: 50, spare_parts: { name: 'Seal' } },
      { id: '3', bill_group_id: null, quantity: 1, rate_per_unit: 9, gst_percent: 0, spare_parts: { name: 'Bolt' } },
    ])
    expect(groups).toHaveLength(2)
    expect(groups[0].lines).toHaveLength(2)
    expect(billGroupTotal(groups[0])).toBe(290)
    expect(groups[1].lines).toHaveLength(1)
  })
})

describe('purchaseBillKey', () => {
  it('uses bill_group_id when present, otherwise the row id', () => {
    expect(purchaseBillKey({ id: 'row1', bill_group_id: 'g1' })).toBe('g1')
    expect(purchaseBillKey({ id: 'row1', bill_group_id: null })).toBe('row1')
  })
})

describe('loadPurchaseBill', () => {
  it('loads every line for a grouped bill, then a legacy row by id', async () => {
    const grouped = [
      { id: '1', bill_group_id: 'g1', quantity: 2, rate_per_unit: 100, gst_percent: 18, freight_amount: 50, machine_id: 'm1', spare_parts: { name: 'Bag' }, spare_parts_suppliers: { name: 'Yulong' } },
      { id: '2', bill_group_id: 'g1', quantity: 1, rate_per_unit: 40, gst_percent: 18, freight_amount: 50, spare_parts: { name: 'Seal' } },
    ]
    const legacy = [{ id: 'old', bill_group_id: null, quantity: 10, rate_per_unit: 100, gst_percent: 18, spare_parts: { name: 'Bearing' }, spare_parts_suppliers: { name: 'Yulong Gattuwala' }, purchased_by: 'Amit Singh' }]
    const client = {
      from: vi.fn((table) => {
        const q = {
          select: vi.fn(() => q),
          eq: vi.fn((col, val) => {
            q._col = col
            q._val = val
            return q
          }),
          in: vi.fn(() => Promise.resolve({ data: [{ id: 'm1', name: 'Hammer Mill' }], error: null })),
          then: (resolve, reject) => {
            if (table === 'machines') return Promise.resolve({ data: [{ id: 'm1', name: 'Hammer Mill' }], error: null }).then(resolve, reject)
            if (q._col === 'bill_group_id' && q._val === 'g1') return Promise.resolve({ data: grouped, error: null }).then(resolve, reject)
            if (q._col === 'bill_group_id') return Promise.resolve({ data: [], error: null }).then(resolve, reject)
            if (q._col === 'id' && q._val === 'old') return Promise.resolve({ data: legacy, error: null }).then(resolve, reject)
            return Promise.resolve({ data: [], error: null }).then(resolve, reject)
          },
        }
        return q
      }),
    }
    const bill = await loadPurchaseBill(client, { plantId: 'p1', id: 'g1' })
    expect(bill.lines).toHaveLength(2)
    expect(bill.lines[0].machines.name).toBe('Hammer Mill')
    const old = await loadPurchaseBill(client, { plantId: 'p1', id: 'old' })
    expect(old.lines).toHaveLength(1)
    expect(old.spare_parts_suppliers.name).toBe('Yulong Gattuwala')
  })
})
