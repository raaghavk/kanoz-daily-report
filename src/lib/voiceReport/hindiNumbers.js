/**
 * Parse Hindi / Hinglish number words and digits.
 * Understands: पचास, साढ़े बारह, डेढ़, ढाई, 12.5, बारह दशमलव पांच, चार हजार पांच सौ.
 */

const ONES = {
  शून्य: 0, zero: 0,
  एक: 1, ek: 1, एकम: 1,
  दो: 2, do: 2, दू: 2,
  तीन: 3, teen: 3, tin: 3,
  चार: 4, char: 4, chaar: 4,
  पांच: 5, पाँच: 5, panch: 5, paanch: 5,
  छह: 6, छे: 6, छः: 6, chhe: 6, chhah: 6, six: 6,
  सात: 7, saat: 7, seven: 7,
  आठ: 8, aath: 8, ath: 8, eight: 8,
  नौ: 9, nau: 9, nine: 9,
}

const TEENS = {
  दस: 10, das: 10, dus: 10, ten: 10,
  ग्यारह: 11, ग्यारा: 11, gyarah: 11, eleven: 11,
  बारह: 12, बार: 12, barah: 12, twelve: 12,
  तेरह: 13, terah: 13, thirteen: 13,
  चौदह: 14, chaudah: 14, fourteen: 14,
  पंद्रह: 15, पन्द्रह: 15, pandrah: 15, fifteen: 15,
  सोलह: 16, solah: 16, sixteen: 16,
  सत्रह: 17, satrah: 17, seventeen: 17,
  अठारह: 18, atharah: 18, eighteen: 18,
  उन्नीस: 19, उन्निस: 19, unnis: 19, nineteen: 19,
}

const TENS = {
  बीस: 20, bees: 20, twenty: 20,
  तीस: 30, tees: 30, thirty: 30,
  चालीस: 40, chalis: 40, forty: 40,
  पचास: 50, pachas: 50, fifty: 50,
  साठ: 60, saath: 60, sixty: 60,
  सत्तर: 70, sattar: 70, seventy: 70,
  अस्सी: 80, assi: 80, eighty: 80,
  नब्बे: 90, nabbe: 90, ninety: 90,
}

const COMPOUND = {
  इक्कीस: 21, बाईस: 22, तेईस: 23, चौबीस: 24, पच्चीस: 25, छब्बीस: 26, सत्ताईस: 27, अट्ठाईस: 28, उनतीस: 29,
  इकतीस: 31, बत्तीस: 32, तैंतीस: 33, चौंतीस: 34, पैंतीस: 35, छत्तीस: 36, सैंतीस: 37, अड़तीस: 38, उनतालीस: 39,
  इकतालीस: 41, बयालीस: 42, तैंतालीस: 43, चौवालीस: 44, पैंतालीस: 45, छियालीस: 46, सैंतालीस: 47, अड़तालीस: 48, उनचास: 49,
  इक्यावन: 51, बावन: 52, तिरपन: 53, चौवन: 54, पचपन: 55, छप्पन: 56, सत्तावन: 57, अट्ठावन: 58, उनसठ: 59,
  इकसठ: 61, बासठ: 62, तिरसठ: 63, चौंसठ: 64, पैंसठ: 65, छियासठ: 66, सड़सठ: 67, अड़सठ: 68, उनहत्तर: 69,
  इकहत्तर: 71, बहत्तर: 72, तिहत्तर: 73, चौहत्तर: 74, पचहत्तर: 75, छिहत्तर: 76, सतहत्तर: 77, अठहत्तर: 78, उनासी: 79,
  इक्यासी: 81, बयासी: 82, तिरासी: 83, चौरासी: 84, पचासी: 85, छियासी: 86, सतासी: 87, अठासी: 88, नवासी: 89,
  इक्यानबे: 91, बानबे: 92, तिरानबे: 93, चौरानबे: 94, पंचानबे: 95, छियानबे: 96, सत्तानबे: 97, अट्ठानबे: 98, निन्यानबे: 99,
}

const SPECIAL = {
  डेढ़: 1.5, देढ़: 1.5, dedh: 1.5,
  ढाई: 2.5, dhai: 2.5, अढ़ाई: 2.5,
}

const HALF_PREFIX = new Set(['साढ़े', 'साढे', 'sadhe', 'saade', 'sare'])
const DOT = new Set(['दशमलव', 'decimal', 'point', 'डॉट'])
const SCALE = {
  सौ: 100, hundred: 100, sau: 100,
  हजार: 1000, हज़ार: 1000, thousand: 1000, hazar: 1000, hazaar: 1000,
  लाख: 100000, lakh: 100000,
}

const DIGIT_RE = /^-?\d+(?:[.,]\d+)?$/

export function normalizeToken(raw) {
  return String(raw || '')
    .normalize('NFC')
    .replace(/[।!?]+$/g, '')
    .replace(/[।]/g, '')
    .replace(/,(?!\d)/g, '')
    .replace(/\.$/, '')
    .trim()
    .toLowerCase()
}

function atomValue(token) {
  if (token in ONES) return ONES[token]
  if (token in TEENS) return TEENS[token]
  if (token in TENS) return TENS[token]
  if (token in COMPOUND) return COMPOUND[token]
  if (token in SPECIAL) return SPECIAL[token]
  if (DIGIT_RE.test(token)) return parseFloat(token.replace(',', '.'))
  return null
}

export function isNumberishToken(raw) {
  const t = normalizeToken(raw)
  if (!t) return false
  if (HALF_PREFIX.has(t) || DOT.has(t) || t in SCALE) return true
  return atomValue(t) != null
}

/**
 * Consume a run of number words / digits starting at `start`.
 * Returns { value, tokensConsumed } or null.
 */
export function parseNumberRun(tokens, start = 0) {
  let i = start
  let half = false
  const t0 = normalizeToken(tokens[i])
  if (HALF_PREFIX.has(t0)) {
    half = true
    i++
  }

  let total = 0
  let current = 0
  let saw = false
  let awaitingDecimal = false
  let decimalDigits = ''

  while (i < tokens.length) {
    const t = normalizeToken(tokens[i])
    if (!t) { i++; continue }

    if (DOT.has(t) && saw && !awaitingDecimal) {
      awaitingDecimal = true
      i++
      continue
    }

    if (awaitingDecimal) {
      const d = atomValue(t)
      if (d == null || d < 0) break
      decimalDigits += String(Math.trunc(d))
      i++
      continue
    }

    if (t in SCALE) {
      const scale = SCALE[t]
      const n = current === 0 ? 1 : current
      if (scale === 100) current = n * 100
      else {
        total += n * scale
        current = 0
      }
      saw = true
      i++
      continue
    }

    const v = atomValue(t)
    if (v == null) break
    if (Number.isInteger(v) && v >= 100) {
      current = current === 0 ? v : current + v
    } else {
      current += v
    }
    saw = true
    i++
  }

  if (!saw && !half) return null
  let value = total + current
  if (decimalDigits) {
    value = parseFloat(`${Math.trunc(value)}.${decimalDigits}`)
  }
  if (half) value += 0.5
  return { value, tokensConsumed: i - start }
}

/** First number found in a token list. */
export function firstNumber(tokens) {
  for (let i = 0; i < tokens.length; i++) {
    const parsed = parseNumberRun(tokens, i)
    if (parsed) return parsed.value
  }
  return null
}

/** All numbers with their token index. */
export function allNumbers(tokens) {
  const out = []
  let i = 0
  while (i < tokens.length) {
    const parsed = parseNumberRun(tokens, i)
    if (parsed) {
      out.push({ value: parsed.value, index: i, length: parsed.tokensConsumed })
      i += parsed.tokensConsumed
    } else {
      i++
    }
  }
  return out
}
