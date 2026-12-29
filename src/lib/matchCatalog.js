/** Fuzzy name match for OCR → existing suppliers / spare parts. */

export function normalizeCatalogName(raw) {
  return String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

export function catalogMatchScore(query, candidate) {
  const q = normalizeCatalogName(query)
  const c = normalizeCatalogName(candidate)
  if (!q || !c) return 0
  if (q === c) return 1
  if (c.includes(q) || q.includes(c)) return 0.86
  const qTokens = q.split(' ').filter(Boolean)
  const cTokens = c.split(' ').filter(Boolean)
  if (!qTokens.length || !cTokens.length) return 0
  let hits = 0
  for (const t of qTokens) {
    if (cTokens.some(ct => ct === t || ct.includes(t) || t.includes(ct))) hits += 1
  }
  return (hits / qTokens.length) * 0.7
}

export function bestCatalogMatch(query, items, namesOf, minScore = 0.5) {
  let best = null
  let bestScore = minScore
  for (const item of items || []) {
    const names = namesOf(item)
    const list = Array.isArray(names) ? names : [names]
    for (const name of list) {
      const score = catalogMatchScore(query, name)
      if (score > bestScore) {
        best = item
        bestScore = score
      }
    }
  }
  return best
}
