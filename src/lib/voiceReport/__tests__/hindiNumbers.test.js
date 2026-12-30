import { describe, it, expect } from 'vitest'
import { parseNumberRun, tokenize } from '../hindiNumbers'
import { parseHindiNumber } from '../parseVoiceReport'

function n(text) {
  return parseHindiNumber(text)
}

describe('parseHindiNumber', () => {
  it('parses digits', () => {
    expect(n('12.5')).toBe(12.5)
    expect(n('50')).toBe(50)
  })

  it('parses common Hindi number words', () => {
    expect(n('पचास')).toBe(50)
    expect(n('बारह')).toBe(12)
    expect(n('दो')).toBe(2)
    expect(n('अस्सी')).toBe(80)
    expect(n('उन्नीस')).toBe(19)
  })

  it('parses साढ़े as +0.5 including before सौ', () => {
    expect(n('साढ़े बारह')).toBe(12.5)
    expect(n('साढ़े तीन')).toBe(3.5)
    expect(n('साढ़े तीन सौ')).toBe(350)
  })

  it('parses डेढ़, डेढ without nukta, and ढाई', () => {
    expect(n('डेढ़')).toBe(1.5)
    expect(n('डेढ')).toBe(1.5)
    expect(n('ढाई')).toBe(2.5)
  })

  it('parses सवा and पौने fractions', () => {
    expect(n('सवा तीन')).toBe(3.25)
    expect(n('पौने दो')).toBe(1.75)
  })

  it('parses निन्यानवे and other 1–99 words', () => {
    expect(n('निन्यानवे')).toBe(99)
    expect(n('निन्यानबे')).toBe(99)
    expect(n('इक्कीस')).toBe(21)
    expect(n('पचपन')).toBe(55)
  })

  it('parses thousands', () => {
    expect(n('चार हजार पांच सौ')).toBe(4500)
    expect(n('दो हज़ार पाँच सौ')).toBe(2500)
    expect(n('एक सौ बीस')).toBe(120)
    expect(n('दो सौ')).toBe(200)
  })

  it('parses दशमलव and English point decimals', () => {
    expect(n('बारह दशमलव पांच')).toBe(12.5)
    expect(n('बारह point पाँच')).toBe(12.5)
  })

  it('parses Devanagari digits', () => {
    expect(n('१२००')).toBe(1200)
    expect(n('१२.५')).toBe(12.5)
  })

  it('parses attached units as a split number + unit', () => {
    expect(tokenize('1200kg')[0]).toBe('1200')
    expect(tokenize('50ton')[1].toLowerCase()).toBe('ton')
    expect(n('1200kg')).toBe(1200)
    expect(n('50ton')).toBe(50)
    expect(n('१२००किलो')).toBe(1200)
  })

  it('parses English number words 1–99', () => {
    expect(n('one')).toBe(1)
    expect(n('two')).toBe(2)
    expect(n('three')).toBe(3)
    expect(n('four')).toBe(4)
    expect(n('five')).toBe(5)
    expect(n('six')).toBe(6)
    expect(n('seven')).toBe(7)
    expect(n('eight')).toBe(8)
    expect(n('nine')).toBe(9)
    expect(n('ten')).toBe(10)
    expect(n('eleven')).toBe(11)
    expect(n('twelve')).toBe(12)
    expect(n('thirteen')).toBe(13)
    expect(n('fourteen')).toBe(14)
    expect(n('fifteen')).toBe(15)
    expect(n('sixteen')).toBe(16)
    expect(n('seventeen')).toBe(17)
    expect(n('eighteen')).toBe(18)
    expect(n('nineteen')).toBe(19)
    expect(n('twenty')).toBe(20)
    expect(n('thirty')).toBe(30)
    expect(n('forty')).toBe(40)
    expect(n('fifty')).toBe(50)
    expect(n('sixty')).toBe(60)
    expect(n('seventy')).toBe(70)
    expect(n('eighty')).toBe(80)
    expect(n('ninety')).toBe(90)
    expect(n('fifty five')).toBe(55)
    expect(n('twenty one')).toBe(21)
    expect(n('forty two')).toBe(42)
    expect(n('ninety nine')).toBe(99)
  })

  it('parses every Hindi 1–99 word', () => {
    const table = {
      एक: 1, दो: 2, तीन: 3, चार: 4, पांच: 5, छह: 6, सात: 7, आठ: 8, नौ: 9,
      दस: 10, ग्यारह: 11, बारह: 12, तेरह: 13, चौदह: 14, पंद्रह: 15, सोलह: 16, सत्रह: 17, अठारह: 18, उन्नीस: 19,
      बीस: 20, इक्कीस: 21, बाईस: 22, तेईस: 23, चौबीस: 24, पच्चीस: 25, छब्बीस: 26, सत्ताईस: 27, अट्ठाईस: 28, उनतीस: 29,
      तीस: 30, इकतीस: 31, बत्तीस: 32, तैंतीस: 33, चौंतीस: 34, पैंतीस: 35, छत्तीस: 36, सैंतीस: 37, अड़तीस: 38, उनतालीस: 39,
      चालीस: 40, इकतालीस: 41, बयालीस: 42, तैंतालीस: 43, चौवालीस: 44, पैंतालीस: 45, छियालीस: 46, सैंतालीस: 47, अड़तालीस: 48, उनचास: 49,
      पचास: 50, इक्यावन: 51, बावन: 52, तिरपन: 53, चौवन: 54, पचपन: 55, छप्पन: 56, सत्तावन: 57, अट्ठावन: 58, उनसठ: 59,
      साठ: 60, इकसठ: 61, बासठ: 62, तिरसठ: 63, चौंसठ: 64, पैंसठ: 65, छियासठ: 66, सड़सठ: 67, अड़सठ: 68, उनहत्तर: 69,
      सत्तर: 70, इकहत्तर: 71, बहत्तर: 72, तिहत्तर: 73, चौहत्तर: 74, पचहत्तर: 75, छिहत्तर: 76, सतहत्तर: 77, अठहत्तर: 78, उनासी: 79,
      अस्सी: 80, इक्यासी: 81, बयासी: 82, तिरासी: 83, चौरासी: 84, पचासी: 85, छियासी: 86, सतासी: 87, अठासी: 88, नवासी: 89,
      नब्बे: 90, इक्यानबे: 91, बानबे: 92, तिरानबे: 93, चौरानबे: 94, पंचानबे: 95, छियानबे: 96, सत्तानबे: 97, अट्ठानबे: 98,
      निन्यानबे: 99, निन्यानवे: 99,
    }
    for (const [word, value] of Object.entries(table)) {
      expect(n(word), word).toBe(value)
    }
  })

  it('parses romanized Hinglish', () => {
    expect(n('pachas')).toBe(50)
    expect(n('barah')).toBe(12)
  })

  it('returns null for empty / non-numeric', () => {
    expect(n('')).toBe(null)
    expect(n('हैमर मिल')).toBe(null)
  })

  it('parseNumberRun consumes the run', () => {
    const tokens = ['साढ़े', 'बारह', 'घंटे']
    const r = parseNumberRun(tokens, 0)
    expect(r.value).toBe(12.5)
    expect(r.tokensConsumed).toBe(2)
  })
})
