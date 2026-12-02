// Days on a page, in any of the panel's 15 languages: a date strip's «Sat 26 Dec», «сб, 26 дек.», «Tue, Nov 24», a
// calendar's bare «26» under its month, «26.12», «12月26日». Month and weekday names come from the platform's own
// calendar data (Intl) for every language, short and long, the forms a day takes («декабря») and stands alone in
// («декабрь») — never a list written for one site.

import { looksLikeSlot } from "./rules.ts"
import type { MapItem, PageMap } from "./types.ts"

const LOCALES = ["en", "ru", "uk", "de", "fr", "es", "it", "pt", "tr", "ar", "ja", "ko", "zh-Hans", "zh-Hant", "vi"]

// Chinese, Japanese and Korean names sit next to digits with no space («12月26日»): matched anywhere.
const CJK = /[぀-ヿ㐀-鿿豈-﫿가-힯]/

const clean = (s: string) => s.normalize("NFKC").toLocaleLowerCase().replace(/[.,]/g, "").trim()

interface Matcher {
  re: RegExp | null
  cjk: RegExp | null
}

interface Names {
  months: Matcher[]
  weekdays: Matcher
  // (Decision 38: every month and weekday name, whole, for «is this word a date's word».)
  exact: Set<string>
}

let names: Names | null = null

function partOf(locale: string, opts: Intl.DateTimeFormatOptions, date: Date, type: "month" | "weekday"): string {
  try {
    return new Intl.DateTimeFormat(locale, { ...opts, timeZone: "UTC" }).formatToParts(date).find((p) => p.type === type)?.value ?? ""
  } catch {
    return ""
  }
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

/** One pattern for a set of names: whole words (a month «dec» in «Sat 26 Dec», not in «decide»); CJK ones anywhere. */
function matcher(list: Iterable<string>): Matcher {
  const words: string[] = []
  const cjk: string[] = []
  for (const n of list) {
    if (!n || /^\d+$/.test(n)) continue
    if (CJK.test(n)) cjk.push(n)
    else words.push(n)
  }
  words.sort((a, b) => b.length - a.length)
  cjk.sort((a, b) => b.length - a.length)
  // Letters and digits around a name end it («thg 1» isn't in «thg 12»; «2月» isn't in «12月»).
  return {
    re: words.length ? new RegExp(`(?<![\\p{L}\\p{N}])(?:${words.map(esc).join("|")})(?![\\p{L}\\p{N}])`, "u") : null,
    cjk: cjk.length ? new RegExp(`(?<![\\p{N}])(?:${cjk.map(esc).join("|")})`, "u") : null
  }
}

const hit = (m: Matcher, text: string) => (!!m.re && m.re.test(text)) || (!!m.cjk && m.cjk.test(text))

function allNames(): Names {
  if (names) return names
  const months: Matcher[] = []
  for (let m = 0; m < 12; m++) {
    const d = new Date(Date.UTC(2026, m, 15, 12))
    const set = new Set<string>()
    for (const loc of LOCALES) {
      for (const month of ["short", "long"] as const) {
        set.add(clean(partOf(loc, { month }, d, "month")))
        set.add(clean(partOf(loc, { month, day: "numeric" }, d, "month")))
      }
    }
    months.push(matcher(set))
  }
  const days = new Set<string>()
  for (let w = 0; w < 7; w++) {
    const d = new Date(Date.UTC(2026, 10, 1 + w, 12))
    for (const loc of LOCALES) for (const weekday of ["short", "long"] as const) days.add(clean(partOf(loc, { weekday }, d, "weekday")))
  }
  const exact = new Set<string>([...days, ...months.flatMap((_, m) => {
    const d = new Date(Date.UTC(2026, m, 15, 12))
    return LOCALES.flatMap((loc) => (["short", "long"] as const).flatMap((month) => [clean(partOf(loc, { month }, d, "month")), clean(partOf(loc, { month, day: "numeric" }, d, "month"))]))
  })].filter((n) => n && !/^\d+$/.test(n)).map((n) => n.replace(/[’ʼ`]/g, "'")))
  names = { months, weekdays: matcher([...days].filter((n) => n.length >= 2 || CJK.test(n))), exact }
  return names
}

// (Decision 38: a date's own words — a number, a number with a date unit «12月» «4日» «9일» «2026년», a month or a weekday name
// whole, a weekday in brackets «(金)»; and the words a day cell may carry after a full date: its rates.)
const DATE_UNIT = /^(\d{1,4}(年|月|日|일|월|년|号|號|日目))+$/u
const RATES_AFTER = /^(요금|요금은|rates?|from|price|prices|ab|desde|à partir|da|a partir de|от|цена|fiyat|から|起|料金|giá|السعر)$/iu

/** One word of a date (decision 38). */
// (The small words a written date joins its parts with: «4 de diciembre», «4 of December», «4. Dezember».)
const DATE_JOINERS = new Set(["de", "del", "di", "du", "des", "der", "den", "of", "the", "el", "le", "la", "ve", "và", "и", "та", "і", "в"])

export function isDateToken(token: string): boolean {
  const t = clean(token).replace(/[’ʼ`]/g, "'").replace(/^[([（]|[)\]）]$/g, "")
  if (!t || DATE_JOINERS.has(t)) return true
  if (/^\d{1,4}$/.test(t) || DATE_UNIT.test(t)) return true
  const ex = allNames().exact
  return ex.has(t) || ex.has(t.replace(/\.$/, ""))
}

/** Decision 38 (a): a label made of a date's words only — a month or weekday name or a CJK date unit among them — with
 *  only a price or a rates word allowed after a full date. «우수 8+», «8.9 우수 이용후기», «1/10» aren't. */
export function pureDateLabel(label: string): boolean {
  if (label.length > 60 || looksLikeSlot(label)) return false
  // (Names of more than one word — «thứ sáu», «tháng 12» — taken whole first, each then one named word.)
  let text = clean(label).replace(/[’ʼ`]/g, "'")
  for (const n of [...allNames().exact].filter((x) => x.includes(" ")).sort((a, b) => b.length - a.length)) if (text.includes(n)) text = text.split(n).join(" 1月 ")
  // (A hyphen inside a word stays — «sexta-feira»; one standing apart is a separator.)
  const tokens = text.split(/[\s,;:·•|–—/()（）[\]]+|\s-\s/u).map((x) => x.replace(/^-+|-+$/g, "")).filter(Boolean)
  let named = false
  let full = false
  for (const raw of tokens) {
    const tok = raw.replace(/[.]$/, "")
    if (isDateToken(tok)) {
      if (!/^\d{1,4}$/.test(clean(tok))) named = true
      if (named && tokens.some((x) => /^\d{1,2}$/.test(clean(x)) || DATE_UNIT.test(clean(x)))) full = true
      continue
    }
    if (full && (RATES_AFTER.test(clean(tok)) || /^[€£$₽¥₩₺₴]?\d[\d.,]*[€£$₽¥₩₺₴]?$/.test(clean(tok)))) continue
    return false
  }
  return named
}

/** Decision 38 (b): a bare day number («8», «26», «1/10», «26.12») — a day only inside a date context. */
export function bareDayLabel(label: string): boolean {
  return /^\s*\d{1,2}([./]\d{1,2}\.?)?\s*$/.test(label)
}

/** The month (0–11) a text names, or -1. */
export function monthIn(text: string): number {
  const t = clean(text)
  const { months } = allNames()
  for (let m = 0; m < 12; m++) if (hit(months[m], t)) return m
  return -1
}

function namesMonth(text: string, m: number): boolean {
  return hit(allNames().months[m], clean(text))
}

export function weekdayIn(text: string): boolean {
  return hit(allNames().weekdays, clean(text))
}

// A day's number on its own (not part of a time «12:30», a price «€18» or a year).
// (Never the number of a month or a year written with its sign, «11月», «11월», «2026年»: «Friday, 11月 27» is the 27th, and
// a calendar's header «11月 2026» names no day.)
const DAY_NUMBER = /(?<![\d:.,€$£¥])(0?[1-9]|[12]\d|3[01])(?![\d:])(?!\s*[月월年년])/u
// «26.12», «05.01», «5.1.» — a month of two digits or a closing dot (a rating «9.1» or «4.8» is neither).
const DOTTED = /(?<![\d.,])(0?[1-9]|[12]\d|3[01])[./](0[1-9]|1[0-2]|[1-9]\.)(?![\d:])/

/** A day in a date strip or calendar: a day's number with a month or weekday name, or «26.12». Never a time slot. */
export function isDateLabel(label: string): boolean {
  if (label.length > 60 || looksLikeSlot(label)) return false
  if (DOTTED.test(label)) return true
  if (!DAY_NUMBER.test(label)) return false
  return monthIn(label) >= 0 || weekdayIn(label)
}

/** The page's controls that are the day (YYYY-MM-DD): its number with its month, «26.12», or a calendar's bare «26»
 *  when the page names that month. */
export function dayItems(map: PageMap, iso: string): MapItem[] {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  if (!m) return []
  const month = Number(m[2]) - 1
  const day = Number(m[3])
  const num = new RegExp(`(?<![\\d:.,€$£¥])0?${day}(?![\\d:])`)
  const mm = month + 1
  const dotted = new RegExp(`(?<![\\d.,])0?${day}[./](?:${String(mm).padStart(2, "0")}${mm < 10 ? `|${mm}\\.` : ""})(?![\\d:])`)
  const bare = new RegExp(`^\\s*0?${day}\\s*$`)
  const monthOnPage = namesMonth(map.text, month) || namesMonth(map.title, month) || map.items.some((i) => i.label.length <= 60 && namesMonth(i.label, month))
  // (Decision 45's parse, round 151: «mar» is March in five of the 15 languages and Tuesday in three — the one short form
  // that is both. Beside a day number, on a page that names the asked month and not March, it is Tuesday.)
  const tuesday = new Date(`${iso}T12:00:00Z`).getUTCDay() === 2 && monthOnPage && month !== 2
  return map.items.filter((i) => {
    const l = i.label
    if (l.length > 60) return false
    if (l.includes(iso)) return true
    if (looksLikeSlot(l)) return false
    if (dotted.test(l)) return true
    if (num.test(l) && namesMonth(l, month)) return true
    if (tuesday && num.test(l) && MAR_WEEKDAY.test(l) && monthIn(l.replace(MAR_WEEKDAY, " ")) < 0) return true
    return monthOnPage && bare.test(l)
  })
}

// The short form that is a weekday and a month both (the audit over the 15 languages' Intl names): «mar» — March (en, es,
// it, pt, tr) and Tuesday (fr, es, it).
const MAR_WEEKDAY = /(?<!\p{L})mar\.?(?!\p{L})/iu
/** A label's day on this page: as dayOf, but «mar» beside a day number on a page that names `near`'s month (not March) is
 *  Tuesday of that month when that day is one. */
export function dayOfOnPage(map: PageMap, label: string, near: string): string | null {
  const d = dayOf(label, near)
  const m = /^(\d{4})-(\d{2})-\d{2}$/.exec(near)
  if (!m || !MAR_WEEKDAY.test(label) || monthIn(label.replace(MAR_WEEKDAY, " ")) >= 0) return d
  const month = Number(m[2]) - 1
  if (month === 2 || !(namesMonth(map.text, month) || namesMonth(map.title, month) || map.items.some((i) => i.label.length <= 60 && namesMonth(i.label, month)))) return d
  const n = DAY_NUMBER.exec(label.replace(MAR_WEEKDAY, " "))
  if (!n) return d
  const iso = `${m[1]}-${m[2]}-${String(Number(n[1])).padStart(2, "0")}`
  return new Date(`${iso}T12:00:00Z`).getUTCDay() === 2 ? iso : d
}

/** The day as words for the model: «Sat, 26 Dec 2026». */
export function dayWords(iso: string): string {
  const d = new Date(`${iso}T12:00:00Z`)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })
}

/** The day (YYYY-MM-DD) a label names with its month («Sat 28 Nov», «28.11»), its year the one nearest to `near`
 *  (YYYY-MM-DD); null when the label has no month (a calendar's bare «28»). */
export function dayOf(label0: string, near: string): string | null {
  const ref = /^(\d{4})-(\d{2})-(\d{2})$/.exec(near)
  if (!ref || label0.length > 60) return null
  // (Round 152's corpus check: «Thursday, 3 December 2026, Check-out date» read as 3 October — the «out» of «Check-out» is
  // Portuguese October. A range end's or start's own word is never a month.)
  // (Round 152: nor is the «out» of «Sold out», «booked out», «out of stock».)
  const label = label0.replace(new RegExp(RANGE_END.source, "giu"), " ").replace(new RegExp(RANGE_START.source, "giu"), " ").replace(/(?<!\p{L})(sold\s*out|booked\s*out|out\s+of\s+stock|out\s+of\s+service)(?!\p{L})/giu, " ")
  // (Round 150's real run, a salon site's strip: «mar 08 2026-12-08» — Italian «mar» is Tuesday, and read as March it put the
  // asked day in March, so the run moved to the 9th. A whole ISO date in the label is the label's day.)
  const iso = /(?<!\d)(20\d{2})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])(?!\d)/.exec(label)
  if (iso) return iso[0]
  if (looksLikeSlot(label)) return null
  let month = -1
  let day = 0
  const dotted = DOTTED.exec(label)
  if (dotted) {
    day = Number(dotted[1])
    month = Number(dotted[2].replace(".", "")) - 1
  } else {
    month = monthIn(label)
    const n = DAY_NUMBER.exec(label)
    if (month < 0 || !n) return null
    day = Number(n[1])
  }
  const refMonth = Number(ref[2]) - 1
  let year = Number(ref[1])
  // December's request and a January day: next year; the other way round: last year.
  if (month - refMonth > 6) year--
  if (refMonth - month > 6) year++
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${year}-${pad(month + 1)}-${pad(day)}`
}

const pad2 = (n: number) => String(n).padStart(2, "0")
const DAY_TOKEN = /^(0?[1-9]|[12]\d|3[01])(?:st|nd|rd|th|er|e|º|ª|-?го|-?е)?[.,]?$/iu

// (The director after r155e-dates, ar dates-range/rsearch: «من 4 إلى 6 ديسمبر» was read as 6 Dec alone, so the request's own
// range became a window from today. A request's day words in all 15 languages: Arabic-Indic, Persian and full-width digits
// as ASCII, the bidi marks gone, the Levantine and Maghreb month names, Vietnamese «ngày 4 tháng 12».)
const EN_MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]
const ARABIC_MONTHS: Array<[RegExp, number]> = [
  [/كانون\s+الثاني|جانفي/gu, 0], [/شباط|فيفري/gu, 1], [/آذار|اذار/gu, 2], [/نيسان|أفريل/gu, 3], [/أيار|ايار/gu, 4], [/حزيران|جوان/gu, 5],
  [/تموز|جويلية|يوليوز/gu, 6], [/(?<!\p{L})آب(?!\p{L})|أوت|غشت/gu, 7], [/أيلول|ايلول|شتنبر/gu, 8], [/تشرين\s+الأول|تشرين\s+الاول/gu, 9],
  [/تشرين\s+الثاني|نونبر/gu, 10], [/كانون\s+الأول|كانون\s+الاول|دجنبر/gu, 11]
]

/** A text's day words as the readers take them: ASCII digits, no bidi marks, the Arabic and Vietnamese month forms named. */
export function dayText(text: string): string {
  let t = text
    .replace(/[\u200e\u200f\u061c\u202a-\u202e\u2066-\u2069]/g, "")
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x660))
    .replace(/[\u06f0-\u06f9]/g, (d) => String(d.charCodeAt(0) - 0x6f0))
    .replace(/[\uff10-\uff19]/g, (d) => String(d.charCodeAt(0) - 0xff10))
  if (/[\u0600-\u06ff]/.test(t)) for (const [re, m] of ARABIC_MONTHS) t = t.replace(re, EN_MONTHS[m])
  if (/tháng/iu.test(t)) {
    t = t.replace(/(?<!\p{L})tháng\s*(0?[1-9]|1[0-2])(?!\d)(?:\s*(?:năm\s*)?(\d{4}))?/giu, (_m, mo: string, y?: string) => `${EN_MONTHS[Number(mo) - 1]}${y ? ` ${y}` : ""}`)
    t = t.replace(/(?<!\p{L})ngày\s+(?=\d)/giu, "")
  }
  return t
}

/**
 * The days (YYYY-MM-DD) a text names: «2026-12-04», «4 Dec», «December 4», «Fri, Dec 4», «04.12», «12月4日», «12월 4일»
 * (its year the one nearest to `near`). A calendar's bare «4» names no day.
 */
export function daysInText(text00: string, near: string): string[] {
  const out = new Set<string>()
  const ref = /^(\d{4})-(\d{2})-(\d{2})$/.exec(near)
  if (!ref) return []
  const text0 = dayText(text00)
  // (Round 151: Spanish and Portuguese write «9 de diciembre», «9 de dezembro» — the «de» between a day and its month goes.)
  const text1 = text0.replace(/(?<!\d)(\d{1,2})\s+de\s+(\p{L}+)/giu, (m, d: string, w: string) => (monthIn(w) >= 0 ? `${d} ${w}` : m))
  // (The director after r151i: a range written with one month is two days — «4–6 Dec», «1 - 3 dic 2026», «4.–6. Dez.»,
  // «Dec 4–6», «du 4 au 6 décembre», «с 4 по 6 декабря», «dal 4 al 6 dicembre», «12월 4일–6일», «12月4日〜6日»: each end
  // is written out with the month. And Korean «12월 1, 화» — a month and a day with its weekday, no «일» — is that day.)
  // (And Arabic «من 4 إلى 6», «بين 1 و7», Vietnamese «từ 4 đến 6»; a range ending in a numeric day «4 đến 6/12», «4.–6.12.».)
  const JOIN = "(?:[–—~〜-]|to|till|until|au|al|a|bis|по|до|até|ile|e|إلى|الى|حتى|لغاية|و|đến|tới)"
  const range = (m: string, d1: string, d2: string, w: string, before: boolean) => monthIn(w) >= 0 && Number(d1) < Number(d2) && Number(d2) <= 31 ? (before ? `${w} ${d1} – ${w} ${d2}` : `${d1} ${w} – ${d2} ${w}`) : m
  const text = text1
    .replace(new RegExp(`(?<![\\d.,:/-])(\\d{1,2})\\.?\\s*${JOIN}\\s*(\\d{1,2})([./])(\\d{1,2})\\.?(?:\\3(\\d{4}))?(?![\\d:])`, "giu"), (m, d1: string, d2: string, sep: string, mo: string, y?: string) =>
      Number(mo) >= 1 && Number(mo) <= 12 && Number(d1) < Number(d2) && Number(d2) <= 31 ? `${d1}${sep}${mo}${y ? `${sep}${y}` : sep === "." ? "." : ""} – ${d2}${sep}${mo}${y ? `${sep}${y}` : sep === "." ? "." : ""}` : m)
    .replace(new RegExp(`(?<![\\d.,:])(\\d{1,2})\\.?\\s*${JOIN}\\s*(\\d{1,2})\\.?\\s+(\\p{L}+\\.?)`, "giu"), (m, d1: string, d2: string, w: string) => range(m, d1, d2, w, false))
    .replace(new RegExp(`(\\p{L}+\\.?)\\s+(\\d{1,2})\\s*${JOIN}\\s*(\\d{1,2})(?![\\d:.,])`, "giu"), (m, w: string, d1: string, d2: string) => range(m, d1, d2, w, true))
    .replace(/(?<!\d)(\d{1,2})\s*([月월])\s*(\d{1,2})\s*([日일])\s*(?:[–—~〜-]|부터|から|到|至|起至)\s*(\d{1,2})\s*[日일]/gu, (m, mo: string, k: string, d1: string, dk: string, d2: string) => (Number(d1) < Number(d2) ? `${mo}${k} ${d1}${dk} – ${mo}${k} ${d2}${dk}` : m))
    .replace(/(?<!\d)(\d{1,2})\s*월\s*(\d{1,2})\s*,\s*(?=[월화수목금토일])/gu, "$1월 $2일 ")
  for (const m of text.matchAll(/(?<!\d)(\d{4})-(\d{2})-(\d{2})(?!\d)/g)) out.add(m[0])
  const at = (month: number, day: number) => {
    if (month < 1 || month > 12 || day < 1 || day > 31) return
    let year = Number(ref[1])
    if (month - 1 - (Number(ref[2]) - 1) > 6) year--
    if (Number(ref[2]) - 1 - (month - 1) > 6) year++
    out.add(`${year}-${pad2(month)}-${pad2(day)}`)
  }
  for (const m of text.matchAll(/(?<!\d)(\d{1,2})\s*[月월]\s*(\d{1,2})\s*[日일]/gu)) at(Number(m[1]), Number(m[2]))
  // («26.12», «5.1.»: never a time «19.30» or a price, which have no month of their own.)
  // «12/04/2026», «12/4 – 12/6»: day/month or month/day by the page's habit, which a text alone doesn't say — both
  // readings (one of them is the asked day or neither is; 128, the director: a US-order page never «showed» its dates).
  for (const m of text.matchAll(/(?<![\d/.])(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?(?![\d/])/g)) {
    const [a, b2, y] = [Number(m[1]), Number(m[2]), m[3]]
    for (const [mo, d] of [[b2, a], [a, b2]]) {
      if (mo < 1 || mo > 12 || d < 1 || d > 31) continue
      if (y) out.add(`${y}-${pad2(mo)}-${pad2(d)}`)
      else at(mo, d)
    }
  }
  for (const m of text.matchAll(new RegExp(DOTTED.source.replace("[./]", "\\."), "g"))) if (!/\d[.,]\d{2}\s*(€|\$|£|eur|usd)/i.test(text.slice(m.index ?? 0, (m.index ?? 0) + m[0].length + 5))) at(Number(m[2].replace(".", "")), Number(m[1]))
  const words = text.split(/\s+/)
  words.forEach((w, i) => {
    if (!/\p{L}/u.test(w) || /\d/.test(w) || monthIn(w) < 0 || stayWordPart(words[i - 1], w)) return
    for (const n of [words[i - 1], words[i + 1]]) {
      const num = DAY_TOKEN.exec(n ?? "")
      const d = num ? dayOf(`${num[1]} ${w}`, near) : null
      if (d) out.add(d)
    }
  })
  return [...out]
}

/**
 * The director's hands-on pass on the 2.8 candidate (a hotel's English page): the model's choice «Check out 5 Dec instead»
 * showed as «Check Mon, Oct 5 Dec instead» — the «out» of «Check out», written with a space, is Portuguese October. A word
 * that, with the one before it, is a stay's start or end word («Check out», «check in», «Sold out») is never a month.
 */
function stayWordPart(prev: string | undefined, w: string): boolean {
  if (!prev || !/\p{L}/u.test(prev)) return false
  const joined = `${prev} ${w}`
  const left = joined.replace(new RegExp(RANGE_END.source, "giu"), " ").replace(new RegExp(RANGE_START.source, "giu"), " ").replace(/(?<!\p{L})(sold|booked)\s+out(?!\p{L})/giu, " ")
  return !left.includes(w)
}

const CHOSEN = new Set(["selected", "checked", "pressed", "current"])

/**
 * Whether the page shows the day (YYYY-MM-DD) as set: a field holding it, a day control marked chosen, a control or
 * the text naming it with its month («Fri 4 Dec – Sun 6 Dec», «2026-12-04»). A calendar of many days (each named by
 * its label) counts only by the one marked chosen: a day on offer isn't a day set.
 */
export function showsDay(map: PageMap, iso: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false
  if (map.items.some((i) => !!i.value && (i.value === iso || (i.value.length <= 60 && (dayOf(i.value, iso) === iso || daysInText(i.value, iso).includes(iso)))))) return true
  const days = dayItems(map, iso)
  if (days.some((i) => i.state?.some((s) => CHOSEN.has(s)))) return true
  const named = map.items.filter((i) => i.label.length <= 60 && isDateLabel(i.label)).length
  if (named <= 3 && days.some((i) => !/^\s*\d{1,2}\s*$/.test(i.label) && !i.state?.some((s) => s === "unavailable" || s === "disabled"))) return true
  return daysInText(`${map.title}\n${map.text}`, iso).includes(iso)
}

/** The request names its day only by a weekday («next Friday», «в пятницу», «Monday morning»): no date of its own. */
export function weekdayOnly(text: string, near: string): boolean {
  return weekdayIn(text) && !daysInText(text, near).length && !/(?<!\d)\d{1,2}[./]\d{1,2}(?!\d)/.test(text)
}


/**
 * A text with each day it names in words («Thursday 26 November», «Thu 26 Nov», «26 Nov», «December 4, 2026»,
 * «12月4日») written as YYYY-MM-DD, so one format can show them all (128: the same task said «Thursday 26 November»,
 * «Thu 26 Nov», «26 Nov» and «Thu, Nov 26»). A weekday before the day goes with it; anything else stays as it was.
 */
export function daysAsIso(text: string, near: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(near) || !text) return text
  let out = text.replace(/(?<!\d)(\d{1,2})\s*[月월]\s*(\d{1,2})\s*[日일]/gu, (m, mo: string, d: string) => daysInText(m, near)[0] ?? m)
  const tokens = [...out.matchAll(/\S+/g)].map((m) => ({ text: m[0], at: m.index ?? 0 }))
  const word = (t: string) => t.replace(/^[(«"“]+|[)»"”.,;:!?]+$/gu, "")
  const spans: Array<{ start: number; end: number; iso: string }> = []
  tokens.forEach((tok, i) => {
    const w = word(tok.text)
    // (A lowercase «may» or «mar» is a word of its own: «you may 5…», «mar» the sea.)
    if (!/\p{L}/u.test(w) || /\d/.test(w) || monthIn(w) < 0 || /^(may|mar)$/.test(w) || stayWordPart(tokens[i - 1] && word(tokens[i - 1].text), w)) return
    // A range «4–6 December» / «December 4–6»: both days, as «2026-12-04 – 2026-12-06».
    const range = (t?: { text: string; at: number }) => (t ? /^(0?[1-9]|[12]\d|3[01])[–-](0?[1-9]|[12]\d|3[01])[.,;:!?)]*$/u.exec(t.text) : null)
    const rb = range(tokens[i - 1])
    const ra = rb ? null : range(tokens[i + 1])
    if (rb || ra) {
      const r = (rb ?? ra)!
      const a = dayOf(`${r[1]} ${w}`, near)
      const z = dayOf(`${r[2]} ${w}`, near)
      const from = rb ? i - 1 : i
      const to = rb ? i : i + 1
      if (a && z && !spans.some((x) => x.end > tokens[from].at)) {
        const tail = tokens[to].text.length - tokens[to].text.replace(/[)»"”.,;:!?]+$/u, "").length
        spans.push({ start: tokens[from].at, end: tokens[to].at + tokens[to].text.length - tail, iso: `${a} – ${z}` })
      }
      return
    }
    let first = -1
    let last = -1
    let day = ""
    const before = tokens[i - 1] && DAY_TOKEN.exec(word(tokens[i - 1].text)) ? word(tokens[i - 1].text) : ""
    const after = !before && tokens[i + 1] && DAY_TOKEN.exec(tokens[i + 1].text.replace(/[)»"”.,;:!?]+$/u, "")) ? tokens[i + 1].text : ""
    if (before) [first, last, day] = [i - 1, i, before]
    else if (after) [first, last, day] = [i, i + 1, word(after)]
    else return
    const iso = dayOf(`${DAY_TOKEN.exec(day)?.[1] ?? day} ${w}`, near)
    if (!iso) return
    // (Its year, when written: «December 4, 2026».)
    if (tokens[last + 1] && /^\d{4}[.,;:!?)]*$/.test(tokens[last + 1].text) && word(tokens[last + 1].text) === iso.slice(0, 4)) last++
    // (Its weekday, just before it: «Thursday 26 November», «Thu, Nov 26».)
    if (tokens[first - 1] && /\p{L}/u.test(tokens[first - 1].text) && weekdayIn(word(tokens[first - 1].text)) && word(tokens[first - 1].text).length <= 12) first--
    if (spans.some((s) => s.end > tokens[first].at)) return
    const tail = tokens[last].text.length - tokens[last].text.replace(/[)»"”.,;:!?]+$/u, "").length
    // (A bracket or a quote before it stays: «(Fri, Dec 4 to …)» kept its «(», 128.)
    const lead = tokens[first].text.length - tokens[first].text.replace(/^[(«"“]+/u, "").length
    spans.push({ start: tokens[first].at + lead, end: tokens[last].at + tokens[last].text.length - tail, iso })
  })
  for (const s of spans.reverse()) out = `${out.slice(0, s.start)}${s.iso}${out.slice(s.end)}`
  // A weekday the model wrote before a date goes: the device shows its own («Friday, 2026-12-04» read «Friday, Fri, Dec 4»).
  return out.replace(/([(«"“]?)([\p{L}.]+),?\s+(?=\d{4}-\d{2}-\d{2}(?!\d))/gu, (m, open: string, w: string) => (w.length <= 14 && weekdayWord(w.replace(/\.$/, "")) ? open : m))
}

let longDays: string[] | null = null

/** A weekday's name, its forms too («пятницу», «пятница», «Friday», «Fri»): the platform's names, a case ending aside. */
export function weekdayWord(word: string): boolean {
  if (weekdayIn(word)) return true
  const w = clean(word)
  if (w.length < 5 || /\d/.test(w)) return false
  if (!longDays) {
    const set = new Set<string>()
    for (let d = 0; d < 7; d++) {
      const day = new Date(Date.UTC(2026, 10, 1 + d, 12))
      for (const loc of LOCALES) set.add(clean(partOf(loc, { weekday: "long" }, day, "weekday")))
    }
    longDays = [...set].filter((n) => n.length >= 5)
  }
  return longDays.some((n) => w.startsWith(n.slice(0, -1)) || n.startsWith(w.slice(0, -1)))
}

// Decision 43 (round 150; round 149's W on a hotel's own range picker: set_dates' press on the first day didn't hold, the
// model's press meant as the check-out landed as the check-in, and nothing said so): the start and the end of a stay as the
// page holds them, from its own fields, controls, summary or message — the words for each end in the 15 languages.
export const RANGE_START = /(?<!\p{L})(check[-\s]?in|arrival|start date|pick-?up|llegada|entrada|anreise|ankunft|arrivée|arrivo|chegada|заезд|прибытие|заїзд|giriş|チェックイン|到着|체크인|입실|入住|到达|抵達|الوصول|nhận phòng|ngày đến)(?!\p{L})/iu
export const RANGE_END = /(?<!\p{L})(check[-\s]?out|departure|end date|return date|drop-?off|salida|abreise|départ|partenza|saída|partida|выезд|отъезд|виїзд|çıkış|チェックアウト|出発|체크아웃|퇴실|退房|离店|離店|المغادرة|trả phòng)(?!\p{L})/iu
const HELD = new Set(["selected", "checked", "pressed", "current"])

export interface HeldDates {
  start?: string
  end?: string
  // The page names an end field or control with no day in it: «check-out» shown, not set.
  endOpen?: boolean
}

/** Decision 43 (a): the stay's start and end as the page holds them now; `near` is a day to read short dates by. */
export function heldDates(map: PageMap, near: string): HeldDates {
  const out: HeldDates = {}
  // (The end words go before the day is read: «Check-out, 4 dic» would read «out» as a month, Portuguese October.)
  const bare = (s: string) => s.replace(new RegExp(RANGE_START.source, "giu"), " ").replace(new RegExp(RANGE_END.source, "giu"), " ")
  const dayIn = (raw: string) => {
    const s = bare(raw)
    return dayOf(s, near) ?? daysInText(s, near)[0] ?? (/(\d{4}-\d{2}-\d{2})/.exec(s)?.[1] ?? null)
  }
  // 1. Fields and controls named as an end: «Check-in, 2 dic 2026», a field «Salida» holding «4 dic».
  for (const i of map.items) {
    const words = `${i.label} ${i.hint ?? ""}`
    const isStart = RANGE_START.test(words) && !RANGE_END.test(words)
    const isEnd = RANGE_END.test(words) && !RANGE_START.test(words)
    if (!isStart && !isEnd) continue
    if (i.label.length > 60) continue
    // (Round 151's gate r151k: an opener labelled with its start word and the whole stay — «Заезд · 4–6 дек.», «Check-in ·
    // 4–6 Dec» — holds both ends; read only its first day, it said «check-out not set».)
    const both = isStart && !i.value ? daysInText(bare(i.label), near).sort() : []
    if (both.length === 2 && both[0] < both[1]) {
      out.start ??= both[0]
      out.end ??= both[1]
      continue
    }
    const day = (i.value ? dayIn(i.value) : null) ?? dayIn(i.label)
    if (isStart && day && !out.start) out.start = day
    if (isEnd) {
      if (day && !out.end) out.end = day
      else if (!day && (i.role === "textbox" || i.role === "button" || i.role === "combobox")) out.endOpen = true
    }
  }
  // 2. The page's own message or summary: «Ha seleccionado la fecha del check-in: 2 dic 2026», «Mon 30 Nov — Wed 2 Dec».
  const text = `${map.text ?? ""}`.slice(0, 4000)
  for (const m of text.matchAll(new RegExp(`${RANGE_START.source}[^\\n]{0,40}`, "giu"))) {
    const d = dayIn(m[0])
    if (d && !out.start) out.start = d
  }
  for (const m of text.matchAll(new RegExp(`${RANGE_END.source}[^\\n]{0,40}`, "giu"))) {
    const d = dayIn(m[0])
    if (d && !out.end && d !== out.start) out.end = d
  }
  if (!out.start || !out.end) {
    for (const i of map.items) {
      if (i.label.length > 80) continue
      const two = /\p{L}*\s*\d{1,2}.{0,12}?\s[—–-]\s.{0,6}?\d{1,2}/u.test(i.label) ? daysInText(i.label, near) : []
      if (two.length === 2 && two[0] < two[1]) {
        out.start ??= two[0]
        out.end ??= two[1]
        break
      }
    }
  }
  // 2b (the director after r151i, the W rows of round 149: a booking engine's room page held «2 dic 2026 - 4 dic 2026» in
  // its summary line and checkin=2026-12-02 in its address, and 43 (c) never saw the later start): the page's own summary
  // line naming one range — two days, the first before the second, within a month — and its address's named start and end.
  if (!out.start || !out.end) {
    for (const line of text.split("\n")) {
      if (line.length > 240 || !/[\d日일.]\s*[—–~〜-]\s*\p{L}*\s*\d|\d\s+(?:to|au|al|bis|по|até|ile)\s+\d/u.test(line)) continue
      const two = daysInText(line, near).sort()
      if (two.length === 2 && two[0] < two[1] && Date.parse(two[1]) - Date.parse(two[0]) <= 31 * 86_400_000) {
        out.start ??= two[0]
        out.end ??= two[1]
        break
      }
    }
  }
  if (!out.start || !out.end) {
    try {
      const iso = (v: string) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? v : /^20\d{6}$/.test(v) ? `${v.slice(0, 4)}-${v.slice(4, 6)}-${v.slice(6)}` : null)
      for (const [k, v] of new URL(map.url).searchParams) {
        const d = iso(v)
        if (!d) continue
        if (/^(check-?in|checkin_?date|arrival|arrive|date_?from|from_?date|start_?date|in)$/i.test(k)) out.start ??= d
        else if (/^(check-?out|checkout_?date|departure|depart|date_?to|to_?date|end_?date|out)$/i.test(k)) out.end ??= d
      }
    } catch {
      // (An address that doesn't parse holds nothing.)
    }
  }
  // 3. The days a calendar marks chosen.
  if (!out.start) {
    const chosen = [...new Set(map.items.filter((i) => i.label.length <= 60 && isDateLabel(i.label) && (i.state ?? []).some((s) => HELD.has(s))).map((i) => dayOf(i.label, near)).filter((d): d is string => !!d))].sort()
    if (chosen.length) {
      out.start = chosen[0]
      if (chosen.length > 1 && !out.end) out.end = chosen[chosen.length - 1]
    }
  }
  if (out.end) out.endOpen = undefined
  return out
}

/** Decision 43 (a, b): what the page holds, in the model's line — the start and the end by name, and how the page will take
 *  the next day press when only one end, or none, is held. */
export function heldWords(h: HeldDates): string {
  const start = h.start ? dayWords(h.start) : "not set"
  const end = h.end ? dayWords(h.end) : "not set"
  const next = !h.start ? "; the page will take the next day pressed as the check-in" : !h.end ? `; the page will take the next day pressed as the check-out (a day before ${dayWords(h.start)} as a new check-in)` : ""
  return `the page holds check-in ${start}, check-out ${end}${next}`
}

// Decision 38, from round 149's replay: a range chip «SUN 29 –» names a weekday and a day's number with no month, so it read
// as no day at all and its past day went unseen. The weekday's index (0 Sunday … 6 Saturday) a text names, or -1.
let weekdayIdx: Matcher[] | null = null
export function weekdayIndexIn(text: string): number {
  if (!weekdayIdx) {
    weekdayIdx = []
    for (let w = 0; w < 7; w++) {
      const d = new Date(Date.UTC(2026, 10, 1 + w, 12))
      const set = new Set<string>()
      for (const loc of LOCALES) for (const weekday of ["short", "long"] as const) set.add(clean(partOf(loc, { weekday }, d, "weekday")))
      weekdayIdx.push(matcher([...set].filter((n) => n && (n.length >= 2 || CJK.test(n)))))
    }
  }
  const t = clean(text)
  for (let w = 0; w < 7; w++) if (hit(weekdayIdx[w], t)) return w
  return -1
}

/** A label's day when it is a weekday and a day's number with no month («SUN 29», «Tue 1»): the day nearest to `near`
 *  with that number and weekday, in its month or the one before or after; else dayOf's answer. */
export function dayOfLoose(label: string, near: string): string | null {
  const d = dayOf(label, near)
  if (d) return d
  const w = weekdayIndexIn(label)
  const n = DAY_NUMBER.exec(label)
  if (w < 0 || !n || !/^\d{4}-\d{2}-\d{2}$/.test(near)) return null
  const [y, m] = near.split("-").map(Number)
  const at = Date.parse(`${near}T12:00:00Z`)
  let best: string | null = null
  for (const off of [-1, 0, 1]) {
    const t = Date.UTC(y, m - 1 + off, Number(n[1]), 12)
    const dt = new Date(t)
    if (dt.getUTCDate() !== Number(n[1]) || dt.getUTCDay() !== w) continue
    const iso = dt.toISOString().slice(0, 10)
    if (!best || Math.abs(t - at) < Math.abs(Date.parse(`${best}T12:00:00Z`) - at)) best = iso
  }
  return best
}
