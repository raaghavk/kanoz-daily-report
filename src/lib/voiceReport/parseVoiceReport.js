/**
 * Map a Hindi / Hinglish daily-report transcript onto existing shift-wizard fields.
 * Pure: no I/O. Unmatched fields stay omitted (empty). Does not mutate `context`.
 */
import { allNumbers, normalizeToken, parseNumberRun, tokenize } from './hindiNumbers'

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

const CLAUSE_BREAKS = new Set(['.', '।', '!', '?', ';', 'और', 'and', 'तथा', 'फिर', 'then'])

const SHIFT_FILLERS = new Set([
  'की', 'का', 'के', 'वाली', 'वाले', 'वाला',
  'ki', 'ka', 'ke', 'wali', 'wala', 'wale',
  'of', 'the',
])
const SHIFT_A_PHRASES = [
  ['दिन', 'शिफ्ट'], ['डे', 'शिफ्ट'], ['day', 'shift'],
  ['morning', 'shift'], ['morning'],
  ['a', 'shift'], ['shift', 'a'],
  ['ए', 'शिफ्ट'], ['एशिफ्ट'], ['डेशिफ्ट'],
]
const SHIFT_B_PHRASES = [
  ['रात', 'शिफ्ट'], ['रात'],
  ['night', 'shift'], ['night'],
  ['नाइट', 'शिफ्ट'], ['नाइट'], ['नाइटशिफ्ट'],
  ['b', 'shift'], ['shift', 'b'],
  ['बी', 'शिफ्ट'], ['बीशिफ्ट'],
]

const ISSUE_TYPES = [
  { type: 'Machine', keys: ['मशीन', 'machine', 'mill', 'ब्रेकडाउन', 'breakdown', 'खराब', 'बंद', 'dryer', 'ड्रायर', 'hammer'] },
  { type: 'Labour', keys: ['मजदूर', 'labour', 'labor', 'worker', 'स्टाफ', 'staff'] },
  { type: 'Weather', keys: ['बारिश', 'rain', 'मौसम', 'weather', 'आंधी', 'storm'] },
  { type: 'Raw Material', keys: ['कच्चा', 'raw material', 'husk', 'हस्क', 'shortage'] },
  { type: 'Electrical', keys: ['बिजली', 'power', 'electrical', 'मीटर', 'powercut', 'पावर कट'] },
]

const SEVERITY = [
  { severity: 'critical', keys: ['critical', 'बहुत खराब', 'पूरी तरह बंद', 'emergency'] },
  { severity: 'high', keys: ['high', 'serious', 'गंभीर', 'ज्यादा खराब'] },
  { severity: 'low', keys: ['low', 'हल्की', 'minor'] },
]

const NEGATION = new Set(['नहीं', 'नही', 'nahi', 'no', 'not', 'नहीँ'])

export function editDistance(a, b) {
  const s = String(a || '')
  const t = String(b || '')
  if (s === t) return 0
  if (Math.abs(s.length - t.length) > 2) return 99
  const m = s.length
  const n = t.length
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0))
  for (let i = 0; i <= m; i++) dp[i][0] = i
  for (let j = 0; j <= n; j++) dp[0][j] = j
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = s[i - 1] === t[j - 1] ? 0 : 1
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost)
    }
  }
  return dp[m][n]
}

function fuzzyTokenEq(a, b) {
  if (!a || !b) return false
  if (a === b) return true
  if (a.length >= 3 && b.length >= 3 && (a.includes(b) || b.includes(a))) return true
  if (a.length >= 3 && b.length >= 3 && editDistance(a, b) <= 1) return true
  return false
}

function isClauseBreak(raw) {
  const t = normalizeToken(raw)
  return CLAUSE_BREAKS.has(t) || CLAUSE_BREAKS.has(String(raw || '').trim())
}

export function clauseRange(tokens, idx) {
  let start = idx
  let end = idx
  while (start > 0 && !isClauseBreak(tokens[start - 1])) start--
  while (end < tokens.length - 1 && !isClauseBreak(tokens[end])) end++
  if (isClauseBreak(tokens[end])) end -= 1
  return [start, end]
}

function inClause(qtys, tokens, tokenIndex) {
  const [lo, hi] = clauseRange(tokens, tokenIndex)
  return qtys.filter(q => q.index >= lo && q.index <= hi)
}

function blob(text) {
  return String(text || '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/[\s\-_.]/g, '')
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

function nearestQtyInClause(qtys, tokens, tokenIndex, unit, maxDist = 10) {
  return nearestQty(inClause(qtys, tokens, tokenIndex), tokenIndex, unit, maxDist)
}

/** Bind a quantity to `ownerIdx` only if no rival keyword is closer. */
function nearestOwnedQty(qtys, tokens, ownerIdx, rivalIdxs, unit, maxDist = 10) {
  const local = inClause(qtys, tokens, ownerIdx)
  const owned = local.filter(q => {
    if (unit && q.unit && q.unit !== unit) return false
    const myDist = Math.min(
      Math.abs(q.index - ownerIdx),
      Math.abs(q.index + q.length - 1 - ownerIdx),
    )
    if (myDist > maxDist) return false
    for (const r of rivalIdxs || []) {
      if (r == null || r < 0 || r === ownerIdx) continue
      const rDist = Math.min(
        Math.abs(q.index - r),
        Math.abs(q.index + q.length - 1 - r),
      )
      if (rDist < myDist) return false
    }
    return true
  })
  return nearestQty(owned, ownerIdx, unit, maxDist)
}

function findToken(tokens, pred) {
  for (let i = 0; i < tokens.length; i++) {
    if (pred(normalizeToken(tokens[i]), i, tokens)) return i
  }
  return -1
}

function hasPhrase(tokens, phrase) {
  return findGappedPhraseIndex(tokens, phrase) >= 0
}

/** Match a phrase with optional filler tokens (की/का/वाली/of) between words. Whole tokens only. */
function findGappedPhraseIndex(tokens, phrase, from = 0, to = tokens.length - 1) {
  const hits = findAllGappedPhrases(tokens, phrase, from, to)
  return hits.length ? hits[0] : -1
}

function findAllGappedPhrases(tokens, phrase, from = 0, to = tokens.length - 1) {
  const want = phrase.map(normalizeToken).filter(Boolean)
  if (!want.length) return []
  const hi = Math.min(to, tokens.length - 1)
  const hits = []
  for (let i = Math.max(0, from); i <= hi; i++) {
    if (normalizeToken(tokens[i]) !== want[0]) continue
    if (want.length === 1) {
      hits.push(i)
      continue
    }
    let wi = 1
    let j = i + 1
    let skipped = 0
    while (wi < want.length && j <= hi) {
      const t = normalizeToken(tokens[j])
      if (t === want[wi]) {
        wi += 1
        j += 1
        skipped = 0
        continue
      }
      if (SHIFT_FILLERS.has(t) && skipped < 3) {
        j += 1
        skipped += 1
        continue
      }
      break
    }
    if (wi === want.length) hits.push(i)
  }
  return hits
}

function lastShiftMention(tokens) {
  const mentions = []
  for (const p of SHIFT_A_PHRASES) {
    for (const idx of findAllGappedPhrases(tokens, p)) mentions.push({ idx, shift: 'A', len: p.length })
  }
  for (const p of SHIFT_B_PHRASES) {
    for (const idx of findAllGappedPhrases(tokens, p)) mentions.push({ idx, shift: 'B', len: p.length })
  }
  if (!mentions.length) return undefined
  mentions.sort((a, b) => a.idx - b.idx || a.len - b.len)
  return mentions[mentions.length - 1].shift
}

function phraseToTokens(s) {
  return tokenize(s).map(normalizeToken).filter(Boolean)
}

function findPhraseIndex(tokens, phrase) {
  const want = phrase.map(normalizeToken).filter(Boolean)
  if (!want.length) return -1
  for (let i = 0; i <= tokens.length - want.length; i++) {
    const ok = want.every((p, j) => fuzzyTokenEq(normalizeToken(tokens[i + j]), p))
    if (ok) return i
  }
  return -1
}

function mentionIndex(tokens, phrases) {
  const ranked = [...phrases].sort((a, b) => b.length - a.length || b.join('').length - a.join('').length)
  let best = -1
  let bestLen = 0
  for (const p of ranked) {
    const idx = findPhraseIndex(tokens, p)
    if (idx >= 0 && p.length > bestLen) {
      best = idx
      bestLen = p.length
    }
  }
  return best
}

function matchCatalog(tokens, items, getName, extraKeys = () => []) {
  const hits = []
  for (const item of items || []) {
    const name = getName(item)
    const extras = extraKeys(item) || []
    const phrases = [name, ...extras].filter(Boolean).map(phraseToTokens).filter(p => p.length)
    const idx = mentionIndex(tokens, phrases)
    if (idx >= 0) hits.push({ item, index: idx })
  }
  return hits
}

function nearbyNegation(tokens, idx) {
  const [lo, hi] = clauseRange(tokens, idx)
  for (let i = lo; i <= hi; i++) {
    const t = normalizeToken(tokens[i])
    if (NEGATION.has(t)) return true
    if (t === 'कोई') {
      for (let j = i; j <= Math.min(hi, i + 3); j++) {
        if (NEGATION.has(normalizeToken(tokens[j]))) return true
      }
    }
  }
  return false
}

const MACHINE_ALIASES = (m) => {
  const n = (m.name || '').toLowerCase()
  const t = (m.machine_type || '').toLowerCase()
  const extra = []
  const blobAll = `${n} ${t}`
  if (/hammer/.test(blobAll)) extra.push('हैमर', 'हैमर मिल', 'हैमा मिल', 'हेमर मिल', 'हैमा', 'हेमर', 'hammer mill', 'hammer')
  if (/log\s*eater|logeater/.test(blobAll)) extra.push('लॉग ईटर', 'लोग ईटर', 'log eater', 'logeater')
  if (/dryer|drier/.test(blobAll)) extra.push('ड्रायर', 'ड्रायर', 'dryer')
  if (/pellet/.test(blobAll)) extra.push('पेलेट मिल', 'pellet mill')
  if (/hopper/.test(blobAll)) extra.push('हॉपर', 'hopper')
  if (/mixer/.test(blobAll)) extra.push('मिक्सर', 'mixer')
  return extra
}

const MATERIAL_ALIASES = (rm) => {
  const n = (rm.name || '').toLowerCase()
  const extra = []
  if (/husk/.test(n)) extra.push('हस्क', 'भूसा', 'bhusa', 'husk')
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

function qtyForMaterial(qtys, tokens, idx) {
  return nearestQtyInClause(qtys, tokens, idx, UNIT.KG, 10)
    || nearestQtyInClause(qtys, tokens, idx, UNIT.MT, 10)
    || nearestQty(qtys.filter(q => q.unit === UNIT.KG || q.unit === UNIT.MT), idx, null, 6)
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

  // --- shift (token / phrase, not substring; last mention wins) ---
  const shift = lastShiftMention(tokens)
  if (shift) fields.shift = shift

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
      const powerNums = qtys.filter(q => !q.unit)
      if (powerNums.length >= 2 && fields.start_power_reading == null && fields.end_power_reading == null) {
        fields.start_power_reading = powerNums[0].value
        fields.end_power_reading = powerNums[1].value
      }
    }
  }

  // --- catalog hits (needed before binding hours so rivals can steal) ---
  const machineHits = matchCatalog(tokens, context.machines, m => m.name, MACHINE_ALIASES)
  const equipment = context.equipment || context.diesel || []
  const eqHits = matchCatalog(tokens, equipment, e => e.equipment_name || e.name, EQUIP_ALIASES)
  const machineFields = []
  const hourQtys = qtys.filter(q => q.unit === UNIT.HR)
  const litreQtys = qtys.filter(q => q.unit === UNIT.L)
  const didNotRun = /नहीं चली|नही चली|did not run|no production|बंद रही|नहीं चला/.test(text)
  const globalBdIdx = findToken(tokens, (t, i, ts) => {
    const w = `${t} ${normalizeToken(ts[i + 1])} ${normalizeToken(ts[i - 1])}`
    return /ब्रेकडाउन|breakdown|खराब घंट|idle/.test(w) && !nearbyNegation(ts, i)
  })

  if (machineHits.length) {
    for (const { item: m, index: nameIdx } of machineHits) {
      const rivals = [
        ...machineHits.map(h => h.index).filter(i => i !== nameIdx),
        ...eqHits.map(h => h.index),
      ]
      const q = nearestOwnedQty(hourQtys, tokens, nameIdx, rivals, UNIT.HR, 10)
        || nearestOwnedQty(qtys, tokens, nameIdx, rivals, UNIT.HR, 8)
      const row = { id: m.id, name: m.name }
      const [clo, chi] = clauseRange(tokens, nameIdx)
      const clauseDidNotRun = tokens.slice(clo, chi + 1).join(' ').match(/नहीं चली|नही चली|did not run|no production|बंद रही|नहीं चला/)
      if ((clauseDidNotRun || (didNotRun && machineHits.length === 1)) && !q) {
        row.did_not_run = true
      } else if (q) {
        row.hours = q.value
        row.did_not_run = false
      }
      const bdIdx = findToken(tokens, (t, i, ts) => {
        if (i < clo || i > chi) return false
        const w = `${t} ${normalizeToken(ts[i + 1])} ${normalizeToken(ts[i - 1])}`
        return /ब्रेकडाउन|breakdown|खराब घंट|idle/.test(w) && !nearbyNegation(ts, i)
      })
      const bdAt = bdIdx >= 0 ? bdIdx : globalBdIdx
      if (bdAt >= 0) {
        const bq = nearestQtyInClause(qtys, tokens, bdAt, UNIT.HR, 8)
          || nearestQtyInClause(qtys, tokens, bdAt, null, 4)
        if (bq) row.breakdown_hrs = bq.value
      }
      const fromIdx = findToken(tokens, (t, i) => {
        if (i < clo || i > chi) return false
        return t === 'से' || t === 'from'
      })
      if (fromIdx >= 0) {
        const left = parseTimeToken(tokens[fromIdx - 1]) || parseTimeToken(tokens[fromIdx - 2])
        const right = parseTimeToken(tokens[fromIdx + 1]) || parseTimeToken(tokens[fromIdx + 2])
        if (left) row.from_time = left
        if (right) row.to_time = right
      }
      if (row.hours != null || row.from_time || row.did_not_run || row.breakdown_hrs != null) machineFields.push(row)
    }
  } else if (hourQtys.length && /मशीन|machine|mill|हैमर|हैमा|ड्रायर/.test(hay)) {
    unmatched.push('machine_hours')
  }

  if (machineFields.length) fields.machines = machineFields

  // --- production (MT) ---
  const prodIdx = findToken(tokens, (t, i, ts) => {
    const w = `${t} ${normalizeToken(ts[i + 1])} ${normalizeToken(ts[i - 1])}`
    return /उत्पादन|प्रोडक्शन|production|पेलेट|pellet|output/.test(w)
  })
  if (prodIdx >= 0 || /उत्पादन|प्रोडक्शन|production/.test(hay)) {
    const local = prodIdx >= 0 ? inClause(qtys, tokens, prodIdx) : qtys
    const q = (prodIdx >= 0 ? nearestQty(local, prodIdx, UNIT.MT, 10) : null)
      || local.find(x => x.unit === UNIT.MT)
      || qtys.find(x => x.unit === UNIT.MT)
      || (prodIdx >= 0 ? nearestQty(local, prodIdx, null, 6) : null)
    if (q) {
      fields.production = [{
        quantity: toMt(q.value, q.unit),
        machine_id: machineFields[0]?.id || null,
        machine_name: machineFields[0]?.name || null,
      }]
    }
  }

  // --- raw materials (kg) — keyword and quantity in any order ---
  const materialHits = matchCatalog(tokens, context.rawMaterials, rm => rm.name, MATERIAL_ALIASES)
  const usedIdx = findToken(tokens, t => /यूज|used|उपयोग|खपा|use|इस्तेमाल|इस्तमाल/.test(t))
  if (materialHits.length) {
    fields.rawMaterials = materialHits.map(({ item: rm, index: idx }) => {
      const q = qtyForMaterial(qtys, tokens, idx)
        || (usedIdx >= 0 ? nearestQtyInClause(qtys, tokens, usedIdx, UNIT.KG, 8) : null)
      const usedKg = q ? toKg(q.value, q.unit || UNIT.KG) : null
      return { id: rm.id, name: rm.name, used: usedKg }
    }).filter(r => r.used != null)
    if (!fields.rawMaterials.length) delete fields.rawMaterials
  }

  // --- processing ---
  const routes = context.processRoutes || context.routes || []
  const routeHits = matchCatalog(
    tokens,
    routes,
    r => `${r.name || ''} ${r.input_material_name || ''} ${r.output_material_name || ''}`,
    r => [r.input_material_name, r.output_material_name, r.name].filter(Boolean),
  )
  if (routeHits.length && /प्रोसेस|processing|in-house|इनहाउस|चलाया|convert/.test(hay)) {
    const qIn = qtys.find(q => q.unit === UNIT.KG) || qtys.find(q => q.unit === UNIT.MT)
    const r = routeHits[0].item
    fields.processing = [{
      route_id: r.id,
      route_name: r.name,
      input_material_name: r.input_material_name,
      output_material_name: r.output_material_name,
      input_kg: qIn ? toKg(qIn.value, qIn.unit || UNIT.KG) : null,
      output_kg: qtys.length > 1 ? toKg(qtys[1].value, qtys[1].unit || UNIT.KG) : null,
    }]
  }

  // --- diesel / equipment (hours bound to nearest keyword in this clause) ---
  const dieselTalk = /डीजल|diesel|डीज़ल/.test(hay)
  if (dieselTalk || eqHits.length) {
    const added = /डाला|filled|added|top.?up|भरा/.test(hay)
    const used = /यूज|used|खपा|जला|consumed/.test(hay) || !added
    const dieselWord = findToken(tokens, t => /डीजल|diesel|डीज़ल|जेनरेटर|जनरेटर|generator/.test(t))
    const anchor = eqHits[0]?.index ?? dieselWord
    const machineRivals = machineHits.map(h => h.index)
    const litres = (anchor >= 0 ? nearestOwnedQty(litreQtys, tokens, anchor, machineRivals, UNIT.L, 10) : null)
      || (dieselTalk && litreQtys.length === 1 ? litreQtys[0] : null)
    const hrs = anchor >= 0
      ? nearestOwnedQty(hourQtys, tokens, anchor, machineRivals, UNIT.HR, 8)
      : null
    const target = eqHits[0]?.item || equipment[0]
    if (target && (litres || hrs)) {
      fields.diesel = [{
        id: target.id,
        name: target.equipment_name || target.name,
        used: used && litres ? litres.value : undefined,
        added: added && litres ? litres.value : undefined,
        hours: hrs && (eqHits.length || dieselTalk) ? hrs.value : undefined,
      }]
    }
  }

  // --- pellet wastage ---
  if (/वेस्टेज|wastage|फालतू|बर्बाद/.test(hay)) {
    const q = qtys.find(x => x.unit === UNIT.MT) || qtys.find(x => x.unit === UNIT.KG)
    const pellets = context.pelletStock || context.pelletTypes || []
    const hit = matchCatalog(tokens, pellets, p => p.name)[0]?.item || pellets[0]
    if (hit && q) {
      fields.pelletStock = [{ id: hit.id, name: hit.name, wastage: toMt(q.value, q.unit) }]
    }
  }

  // --- issues (negation scoped to its own clause) ---
  const issueTalk = /इश्यू|issue|समस्या|प्रॉब्लम|problem|खराब|ब्रेकडाउन|breakdown|बंद/.test(hay)
  if (issueTalk) {
    const triggerIdx = findToken(tokens, (t, i, ts) => {
      if (isClauseBreak(ts[i]) || !t) return false
      return /इश्यू|issue|समस्या|प्रॉब्लम|problem|खराब|ब्रेकडाउन|breakdown|बंद/.test(t)
        && !nearbyNegation(ts, i)
    })
    if (triggerIdx >= 0) {
      const [clo, chi] = clauseRange(tokens, triggerIdx)
      let type = 'Other'
      for (const it of ISSUE_TYPES) {
        let hit = -1
        for (const k of it.keys) {
          const idx = findGappedPhraseIndex(tokens, phraseToTokens(k), clo, chi)
          if (idx >= 0) { hit = idx; break }
        }
        if (hit >= 0 && !nearbyNegation(tokens, hit)) {
          type = it.type
          break
        }
      }
      let severity = 'medium'
      for (const s of SEVERITY) {
        if (s.keys.some(k => findGappedPhraseIndex(tokens, phraseToTokens(k), clo, chi) >= 0)) {
          severity = s.severity
          break
        }
      }
      const clauseMachine = machineHits.find(h => h.index >= clo && h.index <= chi)
        || machineHits.find(h => Math.abs(h.index - triggerIdx) <= 5)
      const clauseHay = tokens.slice(clo, chi + 1).map(normalizeToken).join(' ')
      if (clauseMachine && /खराब|बंद|ब्रेकडाउन|breakdown|मशीन|machine/.test(clauseHay)) {
        type = 'Machine'
      }
      const machine = clauseMachine?.item
      fields.issues = [{
        type,
        severity,
        description: text,
        machine_id: type === 'Machine' ? (machine?.id || null) : null,
      }]
    }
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

export { hoursToRange, tokenize }
