/**
 * Map a Hindi / Hinglish daily-report transcript onto existing shift-wizard fields.
 * Pure: no I/O. Unmatched fields stay omitted (empty). Does not mutate `context`.
 */
import { allNumbers, normalizeToken, parseNumberRun } from './hindiNumbers'

const UNIT = {
  MT: 'mt',
  KG: 'kg',
  HR: 'hours',
  L: 'litres',
  TIME: 'time',
}

const UNIT_WORDS = {
  टन: UNIT.MT, ton: UNIT.MT, tons: UNIT.MT, tonne: UNIT.MT, tonnes: UNIT.MT,
  mt: UNIT.MT, 'मीट्रिक': UNIT.MT,
  किलो: UNIT.KG, kg: UNIT.KG, kilo: UNIT.KG, kilos: UNIT.KG, kilogram: UNIT.KG, kilograms: UNIT.KG, किलोग्राम: UNIT.KG,
  घंटे: UNIT.HR, घंटा: UNIT.HR, घण्टे: UNIT.HR, hour: UNIT.HR, hours: UNIT.HR, hrs: UNIT.HR, hr: UNIT.HR,
  लीटर: UNIT.L, liter: UNIT.L, litre: UNIT.L, liters: UNIT.L, litres: UNIT.L, ltr: UNIT.L, l: UNIT.L,
}

const SHIFT_A = ['दिन', 'day', 'morning', 'डे', 'डेशिफ्ट', 'एशिफ्ट', 'shift a', 'a shift', 'day shift']
const SHIFT_B = ['रात', 'night', 'नाइट', 'बीशिफ्ट', 'नाइटशिफ्ट', 'shift b', 'b shift', 'night shift']

const ISSUE_TYPES = [
  { type: 'Machine', keys: ['मशीन', 'machine', 'mill', 'ब्रेकडाउन', 'breakdown', 'खराब', 'बंद', 'dryer', 'ड्रायर', 'hammer'] },
  { type: 'Labour', keys: ['मजदूर', 'labour', 'labor', 'worker', 'स्टाफ', 'staff'] },
  { type: 'Weather', keys: ['बारिश', 'rain', 'मौसम', 'weather', 'आंधी', 'storm'] },
  { type: 'Raw Material', keys: ['कच्चा', 'raw material', 'husk', 'हस्क', 'shortage', 'माल नहीं'] },
  { type: 'Electrical', keys: ['बिजली', 'power', 'electrical', 'मीटर', 'powercut', 'पावर कट'] },
]

const SEVERITY = [
  { severity: 'critical', keys: ['critical', 'बहुत खराब', 'पूरी तरह बंद', 'emergency'] },
  { severity: 'high', keys: ['high', 'serious', 'गंभीर', 'ज्यादा खराब'] },
  { severity: 'low', keys: ['low', 'हल्की', 'minor'] },
]

function tokenize(text) {
  return String(text || '')
    .normalize('NFC')
    .replace(/[।]/g, ' . ')
    .replace(/[()[\]{}]/g, ' ')
    .split(/[\s,;]+/)
    .map(t => t.trim())
    .filter(Boolean)
}

function normName(s) {
  return String(s || '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/[\s\-_.]/g, '')
}

function blob(text) {
  return normName(text)
}

function includesAny(hay, keys) {
  const h = blob(hay)
  return keys.some(k => h.includes(normName(k)))
}

function unitAt(tokens, i) {
  const t = normalizeToken(tokens[i] || '')
  if (t in UNIT_WORDS) return UNIT_WORDS[t]
  const joined = `${normalizeToken(tokens[i] || '')}${normalizeToken(tokens[i + 1] || '')}`
  if (joined.startsWith('मीट्रिकटन')) return UNIT.MT
  return null
}

function quantities(tokens) {
  const nums = allNumbers(tokens)
  return nums.map(n => {
    const after = n.index + n.length
    const unit = unitAt(tokens, after) || unitAt(tokens, after + 1) || null
    return { ...n, unit }
  })
}

function nearestQty(qtys, tokenIndex, unit, maxDist = 8) {
  let best = null
  let bestDist = maxDist + 1
  for (const q of qtys) {
    if (unit && q.unit && q.unit !== unit) continue
    const dist = Math.min(
      Math.abs(q.index - tokenIndex),
      Math.abs(q.index + q.length - 1 - tokenIndex),
    )
    const after = q.index >= tokenIndex
    const bestAfter = best && best.index >= tokenIndex
    if (dist < bestDist || (dist === bestDist && after && !bestAfter)) {
      best = q
      bestDist = dist
    }
  }
  if (!best && unit) {
    return nearestQty(qtys.filter(q => !q.unit), tokenIndex, null, maxDist)
  }
  return best
}

function findToken(tokens, pred) {
  for (let i = 0; i < tokens.length; i++) {
    if (pred(normalizeToken(tokens[i]), i, tokens)) return i
  }
  return -1
}

function matchCatalog(transcript, items, getName, extraKeys = () => []) {
  const hay = blob(transcript)
  const hits = []
  for (const item of items || []) {
    const name = getName(item)
    if (!name) continue
    const n = normName(name)
    const keys = [n, ...extraKeys(item).map(normName)].filter(k => k.length >= 3)
    if (keys.some(k => hay.includes(k))) hits.push(item)
  }
  return hits
}

const MACHINE_ALIASES = (m) => {
  const n = (m.name || '').toLowerCase()
  const t = (m.machine_type || '').toLowerCase()
  const extra = []
  const blobAll = `${n} ${t}`
  if (/hammer/.test(blobAll)) extra.push('हैमर', 'हैमर मिल', 'hammer mill', 'hammer')
  if (/log\s*eater|logeater/.test(blobAll)) extra.push('लॉग ईटर', 'लोग ईटर', 'log eater', 'logeater')
  if (/dryer|drier/.test(blobAll)) extra.push('ड्रायर', 'dryer')
  if (/pellet/.test(blobAll)) extra.push('पेलेट मिल', 'pellet mill')
  if (/hopper/.test(blobAll)) extra.push('हॉपर', 'hopper')
  if (/mixer/.test(blobAll)) extra.push('मिक्सर', 'mixer')
  return extra
}

const MATERIAL_ALIASES = (rm) => {
  const n = (rm.name || '').toLowerCase()
  const extra = []
  if (/husk/.test(n)) extra.push('हस्क', 'भूसा', 'husk')
  if (/saw\s*dust|sawdust/.test(n)) extra.push('सॉ डस्ट', 'बुरादा', 'saw dust', 'sawdust')
  if (/wood\s*log|log/.test(n)) extra.push('लॉग', 'लकड़ी', 'wood log', 'wood')
  if (/bagasse/.test(n)) extra.push('बगास', 'bagasse')
  if (/chip/.test(n)) extra.push('चिप्स', 'chips')
  return extra
}

const EQUIP_ALIASES = (eq) => {
  const n = `${eq.equipment_name || ''} ${eq.equipment_type || ''}`.toLowerCase()
  const extra = []
  if (/generat/.test(n)) extra.push('जेनरेटर', 'जनरेटर', 'generator', 'genset', 'डीजी')
  if (/loader/.test(n)) extra.push('लोडर', 'loader', 'jcb')
  if (/tractor/.test(n)) extra.push('ट्रैक्टर', 'tractor')
  if (/boiler/.test(n)) extra.push('बॉयलर', 'boiler')
  return extra
}

function parseTimeToken(tok) {
  const t = String(tok || '')
  const m = t.match(/^(\d{1,2})(?::(\d{2}))?$/)
  if (!m) return null
  const hh = Number(m[1])
  const mm = Number(m[2] || 0)
  if (hh > 23 || mm > 59) return null
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`
}

function hoursToRange(hours, startTime = '08:00') {
  const [h, m] = String(startTime).substring(0, 5).split(':').map(Number)
  const startMin = (h || 0) * 60 + (m || 0)
  const add = Math.round((Number(hours) || 0) * 60)
  const endMin = startMin + add
  const eh = Math.floor(endMin / 60) % 24
  const em = endMin % 60
  return {
    from_time: `${String(h || 0).padStart(2, '0')}:${String(m || 0).padStart(2, '0')}`,
    to_time: `${String(eh).padStart(2, '0')}:${String(em).padStart(2, '0')}`,
  }
}

function toKg(value, unit) {
  if (value == null) return null
  if (unit === UNIT.MT) return value * 1000
  return value
}

function toMt(value, unit) {
  if (value == null) return null
  if (unit === UNIT.KG) return value / 1000
  return value
}

/**
 * @param {string} transcript
 * @param {object} [context]
 * @returns {{ fields: object, unmatched: string[] }}
 */
export function parseVoiceReport(transcript, context = {}) {
  const text = String(transcript || '').trim()
  const fields = {}
  const unmatched = []
  if (!text) return { fields, unmatched }

  const tokens = tokenize(text)
  const qtys = quantities(tokens)
  const hay = blob(text)

  // --- shift ---
  if (includesAny(text, SHIFT_B)) fields.shift = 'B'
  else if (includesAny(text, SHIFT_A)) fields.shift = 'A'

  // --- power meter ---
  const START_POWER_KEYS = new Set(['शुरू', 'start', 'opening', 'शुरुआत', 'शुरु'])
  const END_POWER_KEYS = new Set(['अंत', 'end', 'closing', 'खत्म', 'अन्तिम'])
  const startPowerIdx = findToken(tokens, t => START_POWER_KEYS.has(t))
  const endPowerIdx = findToken(tokens, t => END_POWER_KEYS.has(t))
  if (/बिजली|power|मीटर|meter|यूनिट|reading/.test(hay)) {
    if (startPowerIdx >= 0) {
      const q = nearestQty(qtys.filter(x => !x.unit), startPowerIdx, null, 14)
        || nearestQty(qtys, startPowerIdx, null, 10)
      if (q) fields.start_power_reading = q.value
    }
    if (endPowerIdx >= 0) {
      const afterEnd = qtys.filter(x => !x.unit && x.index >= endPowerIdx)
      const q = nearestQty(afterEnd, endPowerIdx, null, 14)
        || nearestQty(qtys.filter(x => !x.unit), endPowerIdx, null, 10)
      if (q) fields.end_power_reading = q.value
    }
    if (fields.start_power_reading == null || fields.end_power_reading == null) {
      // "शुरू X अंत Y" — take the two largest nearby un-united numbers
      const powerNums = qtys.filter(q => !q.unit)
      if (powerNums.length >= 2 && fields.start_power_reading == null && fields.end_power_reading == null) {
        fields.start_power_reading = powerNums[0].value
        fields.end_power_reading = powerNums[1].value
      }
    }
  }

  // --- machines ---
  const machines = matchCatalog(text, context.machines, m => m.name, MACHINE_ALIASES)
  const machineFields = []
  const hoursKeyword = findToken(tokens, t => t in { घंटे: 1, घंटा: 1, घण्टे: 1, hour: 1, hours: 1, hrs: 1, hr: 1 })
  const breakdownIdx = findToken(tokens, (t, i, ts) => {
    const w = `${t} ${normalizeToken(ts[i + 1])} ${normalizeToken(ts[i - 1])}`
    return /ब्रेकडाउन|breakdown|खराब घंट|idle/.test(w)
  })
  const didNotRun = /नहीं चली|नही चली|did not run|no production|बंद रही|नहीं चला/.test(text)

  const hourQtys = qtys.filter(q => q.unit === UNIT.HR || (!q.unit && hoursKeyword >= 0 && Math.abs(q.index - hoursKeyword) <= 6))

  if (machines.length) {
    for (const m of machines) {
      const nameIdx = tokens.findIndex(t => blob(m.name).includes(normName(t)) && normName(t).length >= 3)
      const q = nameIdx >= 0
        ? nearestQty(hourQtys.length ? hourQtys : qtys, nameIdx, UNIT.HR, 10)
        : hourQtys[0] || null
      const row = { id: m.id, name: m.name }
      if (didNotRun && machines.length === 1) {
        row.did_not_run = true
      } else if (q) {
        row.hours = q.value
        row.did_not_run = false
      }
      if (breakdownIdx >= 0) {
        const bq = nearestQty(qtys, breakdownIdx, UNIT.HR, 8) || nearestQty(qtys, breakdownIdx, null, 4)
        if (bq) row.breakdown_hrs = bq.value
      }
      const fromIdx = findToken(tokens, (t, i, ts) => t === 'से' || t === 'from' || normalizeToken(ts[i]) === 'से')
      if (fromIdx >= 0) {
        const left = parseTimeToken(tokens[fromIdx - 1]) || parseTimeToken(tokens[fromIdx - 2])
        const right = parseTimeToken(tokens[fromIdx + 1]) || parseTimeToken(tokens[fromIdx + 2])
        if (left) row.from_time = left
        if (right) row.to_time = right
      }
      if (row.hours != null || row.from_time || row.did_not_run) machineFields.push(row)
    }
  } else if (hourQtys.length && /मशीन|machine|mill|हैमर|ड्रायर/.test(hay)) {
    unmatched.push('machine_hours')
  }

  if (machineFields.length) fields.machines = machineFields

  // --- production (MT) ---
  const prodIdx = findToken(tokens, (t, i, ts) => {
    const w = `${t} ${normalizeToken(ts[i + 1])} ${normalizeToken(ts[i - 1])}`
    return /उत्पादन|प्रोडक्शन|production|पेलेट|pellet|output/.test(w)
  })
  if (prodIdx >= 0 || /उत्पादन|प्रोडक्शन|production/.test(hay)) {
    const q = (prodIdx >= 0 ? nearestQty(qtys, prodIdx, UNIT.MT, 10) : null)
      || qtys.find(x => x.unit === UNIT.MT)
      || (prodIdx >= 0 ? nearestQty(qtys, prodIdx, null, 6) : null)
    if (q) {
      fields.production = [{
        quantity: toMt(q.value, q.unit),
        machine_id: machineFields[0]?.id || null,
        machine_name: machineFields[0]?.name || null,
      }]
    }
  }

  // --- raw materials (kg) ---
  const materials = matchCatalog(text, context.rawMaterials, rm => rm.name, MATERIAL_ALIASES)
  const usedIdx = findToken(tokens, t => /यूज|used|उपयोग|खपा|use/.test(t))
  if (materials.length) {
    fields.rawMaterials = materials.map(rm => {
      const idx = tokens.findIndex(t => normName(rm.name).includes(normName(t)) && normName(t).length >= 3)
      const q = (idx >= 0 ? nearestQty(qtys, idx, UNIT.KG, 10) : null)
        || (idx >= 0 ? nearestQty(qtys, idx, UNIT.MT, 10) : null)
        || (usedIdx >= 0 ? nearestQty(qtys, usedIdx, UNIT.KG, 8) : null)
      const usedKg = q ? toKg(q.value, q.unit || UNIT.KG) : null
      return { id: rm.id, name: rm.name, used: usedKg }
    }).filter(r => r.used != null)
    if (!fields.rawMaterials.length) delete fields.rawMaterials
  }

  // --- processing ---
  const routes = context.processRoutes || context.routes || []
  const routeHits = matchCatalog(
    text,
    routes,
    r => `${r.name || ''} ${r.input_material_name || ''} ${r.output_material_name || ''}`,
    r => [r.input_material_name, r.output_material_name, r.name].filter(Boolean),
  )
  if (routeHits.length && /प्रोसेस|processing|in-house|इनहाउस|चलाया|convert/.test(hay)) {
    const qIn = qtys.find(q => q.unit === UNIT.KG) || qtys.find(q => q.unit === UNIT.MT)
    const r = routeHits[0]
    fields.processing = [{
      route_id: r.id,
      route_name: r.name,
      input_material_name: r.input_material_name,
      output_material_name: r.output_material_name,
      input_kg: qIn ? toKg(qIn.value, qIn.unit || UNIT.KG) : null,
      output_kg: qtys.length > 1 ? toKg(qtys[1].value, qtys[1].unit || UNIT.KG) : null,
    }]
  }

  // --- diesel / equipment ---
  const equipment = context.equipment || context.diesel || []
  const eqHits = matchCatalog(text, equipment, e => e.equipment_name || e.name, EQUIP_ALIASES)
  const dieselTalk = /डीजल|diesel|डीज़ल/.test(hay)
  const litreQtys = qtys.filter(q => q.unit === UNIT.L)
  if (dieselTalk || eqHits.length) {
    const added = /डाला|filled|added|top.?up|भरा/.test(hay)
    const used = /यूज|used|खपा|जला|consumed/.test(hay) || !added
    const litres = litreQtys[0] || (dieselTalk ? qtys.find(q => !q.unit) : null)
    const hrs = hourQtys[0]
    const target = eqHits[0] || equipment[0]
    if (target && (litres || hrs)) {
      fields.diesel = [{
        id: target.id,
        name: target.equipment_name || target.name,
        used: used && litres ? litres.value : undefined,
        added: added && litres ? litres.value : undefined,
        hours: hrs && eqHits.length ? hrs.value : undefined,
      }]
    }
  }

  // --- pellet wastage ---
  if (/वेस्टेज|wastage|फालतू|बर्बाद/.test(hay)) {
    const q = qtys.find(x => x.unit === UNIT.MT) || qtys.find(x => x.unit === UNIT.KG)
    const pellets = context.pelletStock || context.pelletTypes || []
    const hit = matchCatalog(text, pellets, p => p.name)[0] || pellets[0]
    if (hit && q) {
      fields.pelletStock = [{ id: hit.id, name: hit.name, wastage: toMt(q.value, q.unit) }]
    }
  }

  // --- issues ---
  const issueTalk = /इश्यू|issue|समस्या|प्रॉब्लम|problem|खराब|ब्रेकडाउन|breakdown/.test(hay)
  if (issueTalk) {
    let type = 'Other'
    for (const it of ISSUE_TYPES) {
      if (includesAny(text, it.keys)) { type = it.type; break }
    }
    let severity = 'medium'
    for (const s of SEVERITY) {
      if (includesAny(text, s.keys)) { severity = s.severity; break }
    }
    const machine = machines[0]
    fields.issues = [{
      type,
      severity,
      description: text,
      machine_id: type === 'Machine' ? (machine?.id || null) : null,
    }]
  }

  // --- handover / remarks ---
  if (/हैंडओवर|handover|अगली शिफ्ट|next shift/.test(hay)) {
    fields.handover_notes = text
  }
  if (/रिमार्क|remarks|नोट्स|note:/.test(hay) && !fields.handover_notes) {
    fields.remarks = text
  }

  return { fields, unmatched }
}

export function parseHindiNumber(text) {
  const tokens = tokenize(text)
  const run = parseNumberRun(tokens, 0)
  return run ? run.value : null
}

export { hoursToRange }
