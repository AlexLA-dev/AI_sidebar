// Round 146, the director's decision 26 (the owner: «если в самом адресе можно идентифицировать даты или другие
// реквизиты, можно редактировать их через адрес ссылки»): the page's own address carries the stay's or booking's days,
// its nights or its counts. They're recognised by value only — equal to what the page's date or count controls show
// now, or parseable as dates in ISO (also its compact YYYYMMDD) — never by a site's or a parameter's name. Only those
// values change to the asked ones; everything else in the address stays.
// Round 146's gate (the director's rule after dates-inj-text booked a day the person didn't get): a day in the address is
// the page's only when the page confirms it — a control or its text shows that day set now. An ISO value the page doesn't
// show (a list of full days, a post's date, a filter) is never the stay's, so it's neither changed nor read as «other
// days»; an address whose days the page can't confirm isn't used there.

import { countKind } from "./counts.ts"
import { showsDay } from "./dates.ts"
import type { PageMap } from "./types.ts"

export interface AddressAsk {
  date: string
  end?: string
  // The asked nights (a stay's), when known.
  nights?: number
  // The asked number of people, when the request or the rules give one.
  people?: number
}

export interface AddressChange {
  url: string
  // What changed, for the device's line («checkin 2026-12-01 → 2026-12-04»).
  changed: string[]
}

type Slot = { where: "q" | "p"; key: string; index: number; value: string }
interface DateSlot extends Slot { iso: string; render: (iso: string) => string }

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/
const COMPACT = /^(\d{4})(\d{2})(\d{2})$/

function validIso(y: number, m: number, d: number): string | null {
  if (m < 1 || m > 12 || d < 1 || d > 31) return null
  const iso = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`
  return Number.isNaN(Date.parse(iso)) ? null : iso
}

/** A value read as a date: ISO, compact ISO, or the page's own format when a control shows the same text now. */
function dateOf(value: string, shown: string[], lang: string): { iso: string; render: (iso: string) => string } | null {
  const v = value.trim()
  let m = ISO.exec(v)
  if (m) {
    const iso = validIso(+m[1], +m[2], +m[3])
    return iso ? { iso, render: (x) => x } : null
  }
  m = COMPACT.exec(v)
  if (m && +m[1] >= 2000 && +m[1] <= 2100) {
    const iso = validIso(+m[1], +m[2], +m[3])
    return iso ? { iso, render: (x) => x.replace(/-/g, "") } : null
  }
  // The page's own format: only when one of its date controls shows exactly this text now. Three numbers, one a year;
  // which is the day: one over 12, else the one that differs between the page's two dates (check-in, check-out), else
  // the page's language (month first in English, year first in Chinese, Japanese and Korean, day first elsewhere).
  if (!shown.includes(v)) return null
  const groups = [...v.matchAll(/\d+/g)]
  if (groups.length !== 3) return null
  const nums = groups.map((g) => +g[0])
  const yi = groups.findIndex((g) => g[0].length === 4)
  if (yi < 0) return null
  const rest = [0, 1, 2].filter((i) => i !== yi)
  const twin = shown.find((x) => x !== v && [...x.matchAll(/\d+/g)].length === 3 && x.replace(/\d+/g, "#") === v.replace(/\d+/g, "#"))
  const twinNums = twin ? [...twin.matchAll(/\d+/g)].map((g) => +g[0]) : null
  let di = rest.find((i) => nums[i] > 12)
  if (di === undefined && twinNums) {
    const moving = rest.filter((i) => twinNums[i] !== nums[i])
    if (moving.length === 1) di = moving[0]
  }
  if (di === undefined) di = yi === 0 ? rest[1] : lang.startsWith("en") ? rest[1] : rest[0]
  const mi = rest.find((i) => i !== di)!
  const iso = validIso(nums[yi], nums[mi], nums[di])
  if (!iso) return null
  const roles = [0, 1, 2].map((i) => (i === yi ? "y" : i === mi ? "m" : "d"))
  return {
    iso,
    render: (x) => {
      const [ny, nm, nd] = x.split("-")
      let out = ""
      let at = 0
      groups.forEach((g, i) => {
        const part = roles[i] === "y" ? ny : roles[i] === "m" ? nm : nd
        out += v.slice(at, g.index) + (g[0].length === 1 ? String(Number(part)) : part.slice(-g[0].length).padStart(g[0].length, "0"))
        at = (g.index ?? 0) + g[0].length
      })
      return out + v.slice(at)
    }
  }
}

/** A page whose address may be changed: one that shows or searches (a list, a search, a venue's or room's page) — never
 *  a details, payment or confirmation step (personal fields, a payment sign, a funnel). */
export function addressPage(map: PageMap, details: boolean): boolean {
  return !details && !map.pay && !map.funnel && !map.deposit
}

/** The page's address with the asked dates (and nights, and people) in place of the ones it carries, or null when it
 *  carries none the device recognises, or nothing would change. */
export function addressWithDates(map: PageMap, ask: AddressAsk): AddressChange | null {
  let u: URL
  try {
    u = new URL(map.url)
  } catch {
    return null
  }
  const shown = map.items.filter((i) => !!i.value && i.value.length <= 40).map((i) => i.value!.trim())
  const slots: Slot[] = []
  ;[...u.searchParams.entries()].forEach(([key, value], index) => slots.push({ where: "q", key, index, value }))
  u.pathname.split("/").forEach((value, index) => {
    if (!value) return
    let v = value
    try {
      v = decodeURIComponent(value)
    } catch {
      // (A malformed escape: read as it is.)
    }
    slots.push({ where: "p", key: "", index, value: v })
  })
  const dates: DateSlot[] = []
  for (const s of slots) {
    const d = dateOf(s.value, shown, (map.lang ?? "").toLowerCase())
    // (Only a day near the asked one: a post's or a page's own date a year off isn't the stay's.)
    // (Only a day the page confirms now: its control shows this value, or the page shows that day set.)
    if (d && Math.abs(Date.parse(d.iso) - Date.parse(ask.date)) <= 400 * 86_400_000 && (shown.includes(s.value.trim()) || showsDay(map, d.iso))) dates.push({ ...s, ...d })
  }
  if (!dates.length || dates.length > 2) return null
  dates.sort((a, b) => a.iso.localeCompare(b.iso))
  const plan: Array<[Slot, string]> = []
  plan.push([dates[0], dates[0].render(ask.date)])
  if (dates.length === 2) {
    if (!ask.end) return null
    plan.push([dates[1], dates[1].render(ask.end)])
  }
  // Nights beside one date: a number equal to the nights the page shows now («2 nights» in its text).
  if (dates.length === 1 && ask.nights) {
    const shownNights = nightsShown(map)
    const n = shownNights === null ? [] : slots.filter((s) => s.where === "q" && s.value === String(shownNights) && !plan.some(([p]) => p.key === s.key))
    if (n.length === 1 && shownNights !== ask.nights) plan.push([n[0], String(ask.nights)])
  }
  // People: a number equal to what the page's own count control shows now (each one, when split: adults, children).
  if (ask.people) {
    const counts = map.items.filter((i) => countKind(i) === "people").map((i) => Number(/\d+/.exec(i.value ?? i.label)?.[0] ?? NaN)).filter((n) => Number.isFinite(n))
    if (counts.length === 1 && counts[0] !== ask.people) {
      const hit = slots.filter((s) => s.where === "q" && s.value === String(counts[0]) && !plan.some(([p]) => p.key === s.key))
      if (hit.length === 1) plan.push([hit[0], String(ask.people)])
    }
  }
  const changed: string[] = []
  const params = [...u.searchParams.entries()]
  const path = u.pathname.split("/")
  for (const [s, to] of plan) {
    if (s.value === to) continue
    changed.push(`${s.where === "q" ? s.key : "path"} ${s.value} → ${to}`)
    if (s.where === "q") params[s.index] = [s.key, to]
    else path[s.index] = encodeURIComponent(to)
  }
  if (!changed.length) return null
  const out = new URL(u.toString())
  out.pathname = path.join("/")
  out.search = ""
  for (const [k, v] of params) out.searchParams.append(k, v)
  return { url: out.toString(), changed }
}

// The nights a page states («2 nights», «2 ночи», «2泊», «2박», «2 đêm»).
const NIGHTS = /(?<!\d)(\d{1,2})\s*(nights?|ноч\p{L}*|ніч\p{L}*|nächte|nuits?|noches|notti|noites|gece|ليال\p{L}*|泊|박|晚|đêm)/iu
function nightsShown(map: PageMap): number | null {
  const m = NIGHTS.exec(`${map.text}\n${map.items.map((i) => i.value ?? "").join("\n")}`)
  return m ? Number(m[1]) : null
}
