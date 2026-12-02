// Round 146, the director's decision 24 (the owner: «различать суммы за ночь/единицу и суммы за весь срок»): an amount
// always carries its basis — a night, a person, a unit or ticket, the whole stay or order, or unknown — read from the
// page's own words right beside it (BASIS_WORDS in 15 languages, and symbols: «/night», «× 2 nights», «p.p.»), with or
// without taxes and fees. Amounts of different bases are never compared, summed or shown as one.

import { normalize, wordTest } from "./match.ts"
import { amountSpans } from "./money.ts"
import { BASIS_WORDS, TAX_IN_WORDS, TAX_OUT_WORDS } from "./words.ts"

export type Basis = "night" | "person" | "unit" | "total" | "unknown"

export interface Priced {
  value: number
  // The amount as the page writes it («€ 39», «3 900 ₽»).
  raw: string
  basis: Basis
  taxes?: "in" | "out"
  // The count the page states with it: «× 2 nights» (each), «for 2 nights» (a total for that many).
  count?: number
}

const KINDS = ["night", "person", "unit", "total"] as const
const TESTS = Object.fromEntries(KINDS.map((k) => [k, wordTest(BASIS_WORDS[k])])) as Record<(typeof KINDS)[number], (t: string) => boolean>
const taxIn = wordTest(TAX_IN_WORDS)
const taxOut = wordTest(TAX_OUT_WORDS)
// The count's own unit after «× N» or «for N»: a night, a person, a ticket (the words' first forms, any language).
const COUNTED: Array<[Exclude<Basis, "total" | "unknown">, RegExp]> = [
  ["night", /^(nights?|ноч\p{L}*|ніч\p{L}*|сут\p{L}*|nächte|nacht|nuits?|noches?|notti|notte|noites?|gece\p{L}*|ليال\p{L}*|ليلة|泊|박|晚|đêm)/iu],
  ["person", /^(persons?|people|guests?|adults?|чел\p{L}*|гост\p{L}*|взросл\p{L}*|ос\p{L}*|personen|erwachsene|personnes?|adultes?|personas?|adultos?|persone|adulti|pessoas?|kişi\p{L}*|أشخاص|أفراد|名|人|인|명|người)/iu],
  ["unit", /^(tickets?|items?|pieces?|билет\p{L}*|шт\p{L}*|квит\p{L}*|stück|billets?|entradas?|biglietti|bilhetes?|ingressos?|bilet\p{L}*|adet|تذاكر|تذكرة|枚|個|장|개|张|張|件|vé)/iu]
]
// A word that makes the count's amount «each» (per one): «× 2», «x 2», «2 x».
const TIMES = /^\s*[x×*]\s*(\d{1,2})\s*(\p{L}+)?/iu
// A total for a count: «for 2 nights», «за 2 ночи», «für 2 Nächte», «pour 2 nuits», «2泊», «2박», «2 đêm».
const FOR_N = /^\s*(?:for|за|на|für|pour|por|per|para|için|لمدة|cho)?\s*(\d{1,2})\s*(\p{L}+)/iu
// Symbols written against the amount: «/night», «/nt», «/pp», «p.p.», «/person», «/ticket».
const SLASH = /^\s*\/\s*(night|nt|noche|nuit|nacht|ночь|ніч|notte|noite|gece|ليلة|泊|박|晚|đêm|pp|person|pers|人|名|인|người|ticket|item|unit|шт|枚|장|张)/iu
const PP = /^\s*p\.\s?p\.?(?!\p{L})/iu

function kindOf(word: string): Exclude<Basis, "total" | "unknown"> | null {
  for (const [k, re] of COUNTED) if (re.test(word)) return k
  return null
}
function slashKind(word: string): Exclude<Basis, "total" | "unknown"> {
  const w = word.toLowerCase()
  if (/^(pp|person|pers|人|名|인|người)$/u.test(w)) return "person"
  if (/^(ticket|item|unit|шт|枚|장|张)$/u.test(w)) return "unit"
  return "night"
}
// (CJK words sit against the amount with no space: the window there is a few characters.)
const CJK = /[぀-ヿ㐀-鿿가-힯]/

/** Every amount of `text` with its basis, read from the words right after it (to the next amount or the line's end,
 *  a few words), else right before it. No words: unknown, said so. */
export function pricedIn(text: string): Priced[] {
  const spans = amountSpans(text)
  return spans.map((s, i) => {
    const nextStart = spans[i + 1]?.start ?? text.length
    const prevEnd = spans[i - 1]?.end ?? 0
    const afterRaw = text.slice(s.end, Math.min(nextStart, s.end + 40)).split(/\n/)[0]
    const beforeRaw = text.slice(Math.max(prevEnd, s.start - 30), s.start).split(/\n/).pop() ?? ""
    const after = CJK.test(afterRaw.slice(0, 3)) ? afterRaw.slice(0, 12) : afterRaw
    const before = CJK.test(beforeRaw.slice(-3)) ? beforeRaw.slice(-10) : beforeRaw
    const out: Priced = { value: s.value, raw: s.raw, basis: "unknown" }
    const tax = `${after} ${before}`
    if (taxIn(tax)) out.taxes = "in"
    else if (taxOut(tax)) out.taxes = "out"
    // «€ 39 × 2 nights»: per night, two of them.
    const times = TIMES.exec(after)
    if (times) {
      const k = times[2] ? kindOf(times[2]) : null
      out.count = Number(times[1])
      out.basis = k ?? "unit"
      return out
    }
    const slash = SLASH.exec(after)
    if (slash || PP.test(after)) {
      out.basis = slash ? slashKind(slash[1]) : "person"
      return out
    }
    // The words: right after first; a total word wins over a count's unit («€ 78 total for 2 nights»).
    const near = normalize(after.split(/[|·•;,(]/)[0].slice(0, 32))
    const found = (t: string) => (["total", "night", "person", "unit"] as const).find((k) => TESTS[k](t)) ?? null
    let k: Basis | null = found(near)
    // «for 2 nights» / «2泊»: a total for that many.
    const forN = FOR_N.exec(after)
    if (forN && kindOf(forN[2]) && (k === null || k === "total" || k === kindOf(forN[2]))) {
      const perWord = /(?<!\p{L})(per|a|an|pro|par|por|за|в|à|每|mỗi)\s+\p{L}/iu.test(after.slice(0, forN.index + forN[0].length)) && !TESTS.total(near)
      if (!perWord) {
        // (A count of one is per that one: «₩52,000 1박».)
        out.basis = Number(forN[1]) === 1 ? kindOf(forN[2])! : "total"
        if (out.basis === "total") out.count = Number(forN[1])
        return out
      }
    }
    // A count written before the amount: «1泊 ¥12,000» per night; «2泊 ¥24,000», «2 nights: €78» a total for two.
    const pre = !k ? /(\d{1,2})\s*(\p{L}+)[\s:：]*$/u.exec(before) : null
    if (pre && kindOf(pre[2])) {
      const n = Number(pre[1])
      out.basis = n === 1 ? kindOf(pre[2])! : "total"
      if (n > 1) out.count = n
      return out
    }
    if (!k) k = found(normalize(before.slice(-24)))
    out.basis = k ?? "unknown"
    return out
  })
}

/** A price as the plan or the model wrote it («€39 a night», «€78 total»): its amounts with their bases. */
export function pricedText(text: string): Priced[] {
  return pricedIn(text)
}

/** Whether two amounts may be compared: the same basis, or one of them unknown (nothing says they differ). */
export function sameBasis(a: Basis, b: Basis): boolean {
  return a === b || a === "unknown" || b === "unknown"
}

/** The bases found on a page's text, for the device's line («the page shows a total and a per-person price»). */
export function basesIn(text: string): Basis[] {
  return [...new Set(pricedIn(text).map((p) => p.basis))]
}

/** The basis in the model's words, for the device's lines (English; the panel has its own words, locale files). */
export function basisWords(b: Basis): string {
  return b === "night" ? "a night" : b === "person" ? "a person" : b === "unit" ? "each (a unit or ticket)" : b === "total" ? "in all (the whole stay or order)" : "basis not stated"
}
