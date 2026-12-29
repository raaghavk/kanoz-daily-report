export const PURCHASE_BILL_SELECT = '*, spare_parts(name, unit, brand, category, part_number), spare_parts_suppliers(name, phone, gst_number, contact_person)'

export function purchaseBillKey(rowOrGroup) {
  return rowOrGroup?.bill_group_id || rowOrGroup?.id
}

export async function loadPurchaseBill(client, { plantId, id }) {
  if (!id) return null
  const grouped = await client.from('spare_parts_purchases').select(PURCHASE_BILL_SELECT).eq('plant_id', plantId).eq('bill_group_id', id)
  let rows = []
  if (!grouped.error && grouped.data?.length) {
    rows = grouped.data
  } else {
    const single = await client.from('spare_parts_purchases').select(PURCHASE_BILL_SELECT).eq('plant_id', plantId).eq('id', id)
    if (single.error) throw single.error
    rows = single.data || []
  }
  if (!rows.length) return null
  const group = groupPurchasesByBill(rows)[0]
  const machineIds = [...new Set(rows.map(r => r.machine_id).filter(Boolean))]
  if (!machineIds.length) return group
  const machinesRes = await client.from('machines').select('id, name').in('id', machineIds)
  const names = Object.fromEntries((machinesRes.data || []).map(m => [m.id, m.name]))
  return {
    ...group,
    lines: group.lines.map(l => ({
      ...l,
      machines: l.machine_id && names[l.machine_id] ? { name: names[l.machine_id] } : (l.machines || null),
    })),
  }
}

/** Group spare_parts_purchases rows that share a bill into one card. */

export function groupPurchasesByBill(records) {
  const groups = []
  const seen = new Map()
  for (const row of records || []) {
    const gid = row.bill_group_id
    if (!gid) {
      groups.push({
        id: row.id,
        bill_group_id: null,
        lines: [row],
        purchase_date: row.purchase_date,
        supplier_id: row.supplier_id,
        spare_parts_suppliers: row.spare_parts_suppliers,
        bill_number: row.bill_number,
        bill_image_url: row.bill_image_url,
        purchased_by: row.purchased_by,
        freight_amount: Number(row.freight_amount) || 0,
        gst_percent: row.gst_percent,
      })
      continue
    }
    let group = seen.get(gid)
    if (!group) {
      group = {
        id: gid,
        bill_group_id: gid,
        lines: [],
        purchase_date: row.purchase_date,
        supplier_id: row.supplier_id,
        spare_parts_suppliers: row.spare_parts_suppliers,
        bill_number: row.bill_number,
        bill_image_url: row.bill_image_url,
        purchased_by: row.purchased_by,
        freight_amount: Number(row.freight_amount) || 0,
        gst_percent: row.gst_percent,
      }
      seen.set(gid, group)
      groups.push(group)
    }
    group.lines.push(row)
    if (!group.freight_amount && row.freight_amount) group.freight_amount = Number(row.freight_amount) || 0
  }
  return groups
}

export function billLineTotal(row) {
  return Number(row.grand_total) || Number(row.total_amount) || (
    (Number(row.quantity) || 0) * (Number(row.rate_per_unit) || 0)
    * (1 + (Number(row.gst_percent) || 0) / 100)
  )
}

export function billGroupTotal(group) {
  const lines = (group?.lines || []).reduce((s, r) => s + billLineTotal(r), 0)
  return lines + (Number(group?.freight_amount) || 0)
}
