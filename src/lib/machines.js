export function findMachineByName(machines, name) {
  const n = String(name || '').trim().toLowerCase()
  if (!n) return null
  return (machines || []).find(m => String(m.name || '').trim().toLowerCase() === n) || null
}

export async function addPlantMachine(client, { plantId, name, sortOrder }) {
  const trimmed = String(name || '').trim()
  if (!trimmed) throw new Error('Machine name is required')
  if (!plantId) throw new Error('Plant is required')
  const { data, error } = await client.from('machines').insert({
    plant_id: plantId,
    name: trimmed,
    is_active: true,
    sort_order: Number.isFinite(sortOrder) ? sortOrder : 0,
  }).select('id, name').single()
  if (error) throw error
  return data
}

export function usageMachineLabel(row) {
  return String(row?.machines?.name || row?.machine_name || '').trim()
}
