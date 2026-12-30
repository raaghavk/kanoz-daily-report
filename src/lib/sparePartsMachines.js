/** Parse optional expected-life hours. Empty is fine; filled values must be > 0. */
export function parseExpectedLifeHours(raw) {
  const s = String(raw ?? '').trim()
  if (!s) return { hours: null, error: null }
  const n = Number(s)
  if (!Number.isFinite(n) || n <= 0) {
    return { hours: null, error: 'Expected life must be a positive number of hours' }
  }
  return { hours: n, error: null }
}

export function mergeMachineIds(fromJoin, defaultMachineId) {
  const ids = [...new Set((fromJoin || []).filter(Boolean))]
  if (defaultMachineId && !ids.includes(defaultMachineId)) ids.push(defaultMachineId)
  return ids
}

/** Part-attributed machines first, then the rest of the plant list. */
export function orderMachinesForUsage(machines, partMachineIds) {
  const preferred = new Set(partMachineIds || [])
  const list = machines || []
  return [
    ...list.filter(m => preferred.has(m.id)),
    ...list.filter(m => !preferred.has(m.id)),
  ]
}

/** Preselect only when the part is attributed to exactly one machine. */
export function usagePreselectMachineId(partMachineIds) {
  const ids = [...new Set((partMachineIds || []).filter(Boolean))]
  return ids.length === 1 ? ids[0] : ''
}

export async function loadPartMachineIds(client, { plantId, partId }) {
  if (!plantId || !partId) return []
  const { data, error } = await client
    .from('spare_parts_plant_machines')
    .select('machine_id')
    .eq('plant_id', plantId)
    .eq('part_id', partId)
  let ids = []
  if (!error) ids = (data || []).map(r => r.machine_id).filter(Boolean)
  const { data: cfg, error: cfgErr } = await client
    .from('spare_parts_plant_config')
    .select('default_machine_id')
    .eq('plant_id', plantId)
    .eq('part_id', partId)
    .maybeSingle()
  if (cfgErr && /default_machine_id|column/i.test(cfgErr.message || '')) return ids
  return mergeMachineIds(ids, cfg?.default_machine_id)
}

export async function savePartMachines(client, { orgId, plantId, partId, machineIds }) {
  const ids = [...new Set((machineIds || []).filter(Boolean))]
  const del = await client
    .from('spare_parts_plant_machines')
    .delete()
    .eq('plant_id', plantId)
    .eq('part_id', partId)
  if (del.error) throw del.error
  if (ids.length) {
    const ins = await client.from('spare_parts_plant_machines').insert(
      ids.map(machine_id => ({ org_id: orgId, plant_id: plantId, part_id: partId, machine_id })),
    )
    if (ins.error) throw ins.error
  }
  // Keep the old single default in sync when that column exists (after #92's migration).
  const one = ids.length === 1 ? ids[0] : null
  const { data: existing } = await client
    .from('spare_parts_plant_config')
    .select('id, min_stock_level')
    .eq('plant_id', plantId)
    .eq('part_id', partId)
    .maybeSingle()
  if (existing?.id) {
    const upd = await client
      .from('spare_parts_plant_config')
      .update({ default_machine_id: one })
      .eq('id', existing.id)
    if (upd.error && !/default_machine_id|column/i.test(upd.error.message || '')) throw upd.error
  } else if (one) {
    const ins = await client.from('spare_parts_plant_config').insert([{
      org_id: orgId,
      plant_id: plantId,
      part_id: partId,
      min_stock_level: 0,
      default_machine_id: one,
    }])
    if (ins.error && !/default_machine_id|column/i.test(ins.error.message || '')) throw ins.error
  }
}

export async function loadPlantMachines(client, plantId) {
  if (!plantId) return []
  const { data, error } = await client
    .from('machines')
    .select('id, name')
    .eq('plant_id', plantId)
    .eq('is_active', true)
    .order('sort_order')
  if (error) throw error
  return data || []
}
