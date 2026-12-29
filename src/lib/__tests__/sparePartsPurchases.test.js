import { describe, it, expect } from 'vitest'
import { groupPurchasesByBill, billGroupTotal } from '../sparePartsPurchases'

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
