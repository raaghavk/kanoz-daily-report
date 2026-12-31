import { hoursToRange } from './parseVoiceReport'
import { newProcessingRunId } from '../processingDeltas'

function hasTyped(value) {
  if (value == null) return false
  if (typeof value === 'string') return value.trim() !== ''
  if (typeof value === 'number') return value !== 0 && !Number.isNaN(value)
  return true
}

/** Any finite number counts, including 0 — for fields whose wizard default is empty, not 0. */
function hasEnteredAmount(value) {
  if (value == null) return false
  if (typeof value === 'string') return value.trim() !== ''
  if (typeof value === 'number') return !Number.isNaN(value)
  return true
}

function machineHasTypedHours(m) {
  if (!m) return false
  if (m.from_time || m.to_time) return true
  if (hasTyped(m.total_hours) || hasTyped(m.production_hours)) return true
  if (hasTyped(m.breakdown_hrs)) return true
  if (m.did_not_run === false) return true
  return false
}

/** Number 0 is the wizard default (untouched). A typed string "0" is a real value. */
export function hasTypedPower(value) {
  if (value == null) return false
  if (typeof value === 'number') return value !== 0 && !Number.isNaN(value)
  if (typeof value === 'string') return value.trim() !== ''
  return true
}

function fillMachineTimes(row, reportData) {
  if (row.from_time && row.to_time) return { from_time: row.from_time, to_time: row.to_time }
  if (row.hours != null) {
    return hoursToRange(row.hours, reportData.start_time || '08:00')
  }
  return {}
}

/**
 * Flatten parser output into review rows.
 * Conflicts (a field the user already typed) default to apply=false.
 */
export function createVoiceDraft(reportData, parsed) {
  const fields = parsed?.fields || {}
  const rows = []
  const push = (row) => rows.push({ apply: !row.conflict, ...row })

  if (fields.shift) {
    const current = reportData.shift || ''
    push({
      id: 'shift',
      group: 'Header',
      label: 'Shift',
      current,
      proposed: fields.shift,
      conflict: hasTyped(current) && current !== fields.shift,
    })
  }
  if (fields.start_power_reading != null) {
    const current = reportData.start_power_reading
    push({
      id: 'start_power_reading',
      group: 'Header',
      label: 'Power start reading',
      current: current || '',
      proposed: fields.start_power_reading,
      conflict: hasTypedPower(current),
    })
  }
  if (fields.end_power_reading != null) {
    const current = reportData.end_power_reading
    push({
      id: 'end_power_reading',
      group: 'Header',
      label: 'Power end reading',
      current: current || '',
      proposed: fields.end_power_reading,
      conflict: hasTypedPower(current),
    })
  }

  for (const m of fields.machines || []) {
    const cur = (reportData.machines || []).find(x => x.id === m.id)
    const times = fillMachineTimes(m, reportData)
    const hours = m.hours
    const conflict = machineHasTypedHours(cur)
    if (m.did_not_run) {
      push({
        id: `machine:${m.id}:idle`,
        group: 'Machines',
        label: `${m.name}: no production`,
        current: cur?.did_not_run ? 'idle' : (cur?.from_time || ''),
        proposed: true,
        conflict,
        machineId: m.id,
        kind: 'machine-idle',
      })
    } else {
      push({
        id: `machine:${m.id}:hours`,
        group: 'Machines',
        label: `${m.name}: hours`,
        current: cur?.total_hours || cur?.from_time || '',
        proposed: {
          hours,
          breakdown_hrs: m.breakdown_hrs,
          from_time: times.from_time,
          to_time: times.to_time,
          did_not_run: false,
        },
        conflict,
        machineId: m.id,
        kind: 'machine-hours',
      })
    }
  }

  for (const p of fields.production || []) {
    if (p.quantity == null) continue
    const existing = (reportData.production || []).find(x =>
      (p.machine_id && x.machine_id === p.machine_id) || hasEnteredAmount(x.quantity),
    )
    push({
      id: `production:${p.machine_id || 'any'}`,
      group: 'Production',
      label: p.machine_name ? `${p.machine_name} production (MT)` : 'Production (MT)',
      current: existing?.quantity === 0 || existing?.quantity ? existing.quantity : '',
      proposed: { quantity: p.quantity, machine_id: p.machine_id },
      conflict: hasEnteredAmount(existing?.quantity),
      kind: 'production',
    })
  }

  for (const rm of fields.rawMaterials || []) {
    if (rm.used == null) continue
    const cur = (reportData.rawMaterials || []).find(x => x.id === rm.id)
    push({
      id: `rm:${rm.id}`,
      group: 'Raw material',
      label: `${rm.name} used (kg)`,
      current: cur?.used || '',
      proposed: rm.used,
      conflict: hasTyped(cur?.used),
      rawMaterialId: rm.id,
      kind: 'raw-used',
    })
  }

  for (const run of fields.processing || []) {
    push({
      id: `proc:${run.route_id || run.route_name}`,
      group: 'Processing',
      label: run.route_name || `${run.input_material_name} → ${run.output_material_name}`,
      current: '',
      proposed: run,
      conflict: false,
      kind: 'processing',
    })
  }

  for (const d of fields.diesel || []) {
    const cur = (reportData.diesel || []).find(x => x.id === d.id)
    const bits = []
    if (d.used != null) bits.push(`used ${d.used} L`)
    if (d.added != null) bits.push(`added ${d.added} L`)
    if (d.hours != null) bits.push(`${d.hours} h`)
    push({
      id: `diesel:${d.id}`,
      group: 'Diesel',
      label: d.name || 'Equipment',
      current: cur ? `used ${cur.used || 0} L` : '',
      proposed: d,
      conflict: hasTyped(cur?.used) || hasTyped(cur?.added) || hasTyped(cur?.hours),
      kind: 'diesel',
    })
  }

  for (const ps of fields.pelletStock || []) {
    const cur = (reportData.pelletStock || []).find(x => x.id === ps.id)
    push({
      id: `pellet:${ps.id}`,
      group: 'Pellet stock',
      label: `${ps.name} wastage (MT)`,
      current: cur?.wastage || '',
      proposed: ps.wastage,
      conflict: hasTyped(cur?.wastage),
      kind: 'pellet-wastage',
      pelletId: ps.id,
    })
  }

  for (const issue of fields.issues || []) {
    push({
      id: `issue:${issue.type}:${issue.description?.slice(0, 24)}`,
      group: 'Issues',
      label: `${issue.type} (${issue.severity})`,
      current: '',
      proposed: issue,
      conflict: false,
      kind: 'issue',
    })
  }

  if (fields.handover_notes) {
    push({
      id: 'handover_notes',
      group: 'Notes',
      label: 'Handover notes',
      current: reportData.handover_notes || '',
      proposed: fields.handover_notes,
      conflict: hasTyped(reportData.handover_notes),
    })
  }
  if (fields.remarks) {
    push({
      id: 'remarks',
      group: 'Notes',
      label: 'Remarks',
      current: reportData.remarks || '',
      proposed: fields.remarks,
      conflict: hasTyped(reportData.remarks),
    })
  }

  return {
    transcript: parsed.transcript || '',
    unmatched: parsed.unmatched || [],
    rows,
  }
}

function recalcDiesel(entry) {
  const opening = parseFloat(entry.opening) || 0
  const added = parseFloat(entry.added) || 0
  const used = parseFloat(entry.used) || 0
  return { ...entry, closing: opening + added - used }
}

function recalcMachine(m) {
  const from = m.from_time
  const to = m.to_time
  if (from && to) {
    const [fh, fm] = from.split(':').map(Number)
    const [th, tm] = to.split(':').map(Number)
    let totalMin = (th * 60 + tm) - (fh * 60 + fm)
    if (totalMin < 0) totalMin += 24 * 60
    const totalHrs = Math.round((totalMin / 60) * 100) / 100
    const breakdownHrs = parseFloat(m.breakdown_hrs) || 0
    return {
      ...m,
      total_hours: totalHrs,
      production_hours: Math.round(Math.max(0, totalHrs - breakdownHrs) * 100) / 100,
    }
  }
  const hours = parseFloat(m.total_hours) || 0
  const breakdownHrs = parseFloat(m.breakdown_hrs) || 0
  return {
    ...m,
    production_hours: Math.round(Math.max(0, hours - breakdownHrs) * 100) / 100,
  }
}

/**
 * Apply selected (apply:true) draft rows onto a copy of reportData.
 * Never writes to the network.
 */
export function applyVoiceDraft(reportData, draft) {
  const next = {
    ...reportData,
    machines: (reportData.machines || []).map(m => ({ ...m })),
    production: [...(reportData.production || [])],
    rawMaterials: (reportData.rawMaterials || []).map(rm => ({ ...rm })),
    processing: [...(reportData.processing || [])],
    diesel: (reportData.diesel || []).map(d => ({ ...d })),
    pelletStock: (reportData.pelletStock || []).map(p => ({ ...p })),
    issues: [...(reportData.issues || [])],
  }

  for (const row of draft.rows || []) {
    if (!row.apply) continue
    const v = row.proposed

    if (row.id === 'shift') {
      next.shift = v
      if (v === 'A') {
        next.start_time = next.start_time || '08:00'
        next.end_time = next.end_time || '20:00'
      } else if (v === 'B') {
        next.start_time = next.start_time || '20:00'
        next.end_time = next.end_time || '08:00'
      }
      continue
    }
    if (row.id === 'start_power_reading') { next.start_power_reading = v; continue }
    if (row.id === 'end_power_reading') { next.end_power_reading = v; continue }
    if (row.id === 'handover_notes') { next.handover_notes = v; continue }
    if (row.id === 'remarks') { next.remarks = v; continue }

    if (row.kind === 'machine-idle') {
      const i = next.machines.findIndex(m => m.id === row.machineId)
      if (i >= 0) {
        next.machines[i] = {
          ...next.machines[i],
          did_not_run: true,
          from_time: '',
          to_time: '',
          total_hours: 0,
          production_hours: 0,
          breakdown_hrs: 0,
        }
      }
      continue
    }
    if (row.kind === 'machine-hours') {
      const i = next.machines.findIndex(m => m.id === row.machineId)
      if (i >= 0) {
        const patch = v || {}
        next.machines[i] = recalcMachine({
          ...next.machines[i],
          did_not_run: false,
          from_time: patch.from_time || next.machines[i].from_time,
          to_time: patch.to_time || next.machines[i].to_time,
          breakdown_hrs: patch.breakdown_hrs ?? next.machines[i].breakdown_hrs,
          total_hours: patch.hours ?? next.machines[i].total_hours,
        })
      }
      continue
    }
    if (row.kind === 'production') {
      const machineId = v.machine_id || next.machines.find(m => !m.did_not_run)?.id || ''
      const existingIdx = next.production.findIndex(p => p.machine_id === machineId)
      const entry = {
        id: existingIdx >= 0 ? next.production[existingIdx].id : Date.now(),
        machine_id: machineId,
        quantity: v.quantity,
        mix_usages: existingIdx >= 0 ? next.production[existingIdx].mix_usages : [],
      }
      if (existingIdx >= 0) next.production[existingIdx] = { ...next.production[existingIdx], ...entry }
      else next.production.push(entry)
      continue
    }
    if (row.kind === 'raw-used') {
      const i = next.rawMaterials.findIndex(rm => rm.id === row.rawMaterialId)
      if (i >= 0) {
        const used = v
        const rm = next.rawMaterials[i]
        const opening = parseFloat(rm.opening) || 0
        const purchased = parseFloat(rm.purchased) || 0
        next.rawMaterials[i] = { ...rm, used, closing: opening + purchased - (parseFloat(used) || 0) }
      }
      continue
    }
    if (row.kind === 'processing') {
      const run = v
      next.processing.push({
        local_id: newProcessingRunId(),
        route_id: run.route_id,
        route_name: run.route_name,
        input_material: run.input_material_name || '',
        input_material_id: run.input_material_id || null,
        output_material: run.output_material_name || '',
        output_material_id: run.output_material_id || null,
        expected_yield_pct: run.expected_yield_pct ?? null,
        stages: run.stages || [],
        machine_hours: {},
        input_kg: run.input_kg ?? '',
        output_kg: run.output_kg ?? '',
        note: 'Filled from voice (review before submit)',
      })
      continue
    }
    if (row.kind === 'diesel') {
      const i = next.diesel.findIndex(d => d.id === v.id)
      if (i >= 0) {
        const cur = next.diesel[i]
        next.diesel[i] = recalcDiesel({
          ...cur,
          used: v.used != null ? v.used : cur.used,
          added: v.added != null ? v.added : cur.added,
          hours: v.hours != null ? v.hours : cur.hours,
        })
      }
      continue
    }
    if (row.kind === 'pellet-wastage') {
      const i = next.pelletStock.findIndex(p => p.id === row.pelletId)
      if (i >= 0) {
        const ps = next.pelletStock[i]
        const wastage = v
        next.pelletStock[i] = {
          ...ps,
          wastage,
          closing: (parseFloat(ps.opening) || 0) + (parseFloat(ps.production) || 0)
            - (parseFloat(ps.dispatch) || 0) - (parseFloat(wastage) || 0)
            + (parseFloat(ps.adjustment) || 0),
        }
      }
      continue
    }
    if (row.kind === 'issue') {
      next.issues.push({
        id: Date.now() + Math.random(),
        type: v.type || 'Other',
        description: v.description || '',
        severity: v.severity || 'medium',
        photo_url: null,
        machine_id: v.machine_id || null,
      })
    }
  }

  return next
}

export { hasTyped, machineHasTypedHours }
