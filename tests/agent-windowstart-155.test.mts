// Decision 57 (the director, after round 154r's cloudbeds c2 — W: the request «the first free dates in the next two weeks»
// named no day; the plan started the window on 2 Dec while it was 1 Dec in the page's zone, so 1 Dec was never in it and
// the card came for 2–4 Dec, 1–3 Dec free): (a) a window the request gives without naming its first day starts today in
// the page's time zone; the plan's later day is kept only when the request (or the person's answer) names it; (b) whether
// today is free is the page's own sign's (as tiqets' disabled «Today»). Four scripts.
import assert from "node:assert/strict"
import { test } from "node:test"

import { dayIn, dayNamedIn, laterStart, startToday } from "../src/shared/agent/runner.ts"
import type { PageMap } from "../src/shared/agent/types.ts"
import type { PlanBooking } from "../src/shared/agent/taskplan.ts"

const TODAY = "2026-12-01"
const L = {
  es: { req: "Reserva una habitación para 2 adultos, 2 noches, en las primeras fechas libres de las próximas dos semanas", named: "Reserva 2 noches desde el 2 de diciembre en las próximas dos semanas", tomorrow: "Reserva 2 noches a partir de mañana, en las próximas dos semanas", weekday: "Reserva 2 noches desde el miércoles, en las próximas dos semanas", held: (a: number, b: number) => `Entrada ${a} dic 2026 · Salida ${b} dic 2026` },
  en: { req: "Book a room for 2 adults, 2 nights, on the first free dates in the next two weeks", named: "Book 2 nights from 2 December in the next two weeks", tomorrow: "Book 2 nights from tomorrow, in the next two weeks", weekday: "Book 2 nights from Wednesday, in the next two weeks", held: (a: number, b: number) => `Check-in ${a} December 2026 · Check-out ${b} December 2026` },
  ru: { req: "Забронируй номер для 2 взрослых на 2 ночи на первые свободные даты в ближайшие две недели", named: "Забронируй 2 ночи со 2 декабря в ближайшие две недели", tomorrow: "Забронируй 2 ночи начиная с завтра, в ближайшие две недели", weekday: "Забронируй 2 ночи со среды, в ближайшие две недели", held: (a: number, b: number) => `Заезд ${a} декабря 2026 · Выезд ${b} декабря 2026` },
  ja: { req: "今後2週間で最初に空いている日程で大人2名、2泊の部屋を予約して", named: "2026年12月2日から今後2週間で2泊予約して", tomorrow: "明日から今後2週間で2泊予約して", weekday: "水曜日から今後2週間で2泊予約して", held: (a: number, b: number) => `チェックイン 2026年12月${a}日 · チェックアウト 2026年12月${b}日` }
} as const
type Lang = keyof typeof L
// The r154r-c2 plan: the window's first stay from 2 Dec.
const c2 = (): PlanBooking => ({ kind: "stay", date: "2026-12-02", dateEnd: "2026-12-04", window: "next_days", windowDays: 14, tz: "America/Mexico_City", personal: false, from: "09:00", until: "21:00", minutes: 15 }) as unknown as PlanBooking

test("57 (a): the c2 shape — the window starts today, the first stay's nights kept (four scripts)", () => {
  for (const lang of Object.keys(L) as Lang[]) {
    const b = c2()
    startToday(b, TODAY, L[lang].req, lang)
    assert.deepEqual([b.date, b.dateEnd], [TODAY, "2026-12-03"], lang)
  }
})

test("57 (a): the plan's later day is kept when the request names it — its date, «tomorrow», its weekday (four scripts)", () => {
  for (const lang of Object.keys(L) as Lang[]) {
    for (const words of [L[lang].named, L[lang].tomorrow, L[lang].weekday]) {
      const b = c2()
      startToday(b, TODAY, words, lang)
      assert.equal(b.date, "2026-12-02", `${lang}: ${words}`)
      assert.equal(dayNamedIn(words, "2026-12-02", TODAY, lang), true, `${lang}: ${words}`)
    }
    // A named stay, or a kind of window that fixes its own days, is never moved.
    const named = { ...c2(), window: undefined } as unknown as PlanBooking
    startToday(named, TODAY, L[lang].req, lang)
    assert.equal(named.date, "2026-12-02", `${lang} named`)
    const weekend = { ...c2(), window: "this_weekend" } as unknown as PlanBooking
    startToday(weekend, TODAY, L[lang].req, lang)
    assert.equal(weekend.date, "2026-12-02", `${lang} weekend`)
  }
})

test("57: today in the page's time zone — 1 Dec in Mexico City while it's 2 Dec in Nicosia", () => {
  const at = new Date("2026-12-01T23:30:00Z")
  assert.equal(dayIn("America/Mexico_City", at), "2026-12-01")
  assert.equal(dayIn("Asia/Nicosia", at), "2026-12-02")
})

test("57 (b): whether today is free is the page's own sign's — the card for 2–4 Dec only once 1 Dec is shown unavailable (four scripts)", () => {
  for (const lang of Object.keys(L) as Lang[]) {
    const b = c2()
    startToday(b, TODAY, L[lang].req, lang)
    const page = { url: "https://hotels.example/r", title: "", lang: "", forms: [], more: 0, part: 1, parts: 1, text: L[lang].held(2, 4), items: [{ id: "go", role: "button", label: "Confirmar" }] } as unknown as PageMap
    const state = (full: string[]) => ({ request: L[lang].req, replies: [], plan: { approved: true, booking: { ...b, dayLast: "2026-12-14" } }, fullStarts: full }) as any
    assert.match(laterStart(state([]), page) ?? "", /later than the request's first day/, `${lang} 1 Dec never shown unavailable`)
    assert.equal(laterStart(state([TODAY]), page), null, `${lang} today shown unavailable by the page`)
  }
})

// The director after r155a-x3 (en dates-decoy ×2): «the first free dates from 1 December 2026», the plan's own 2–4 Dec — the
// window had started today (the stand's 20 Nov) and 2 Dec was refused as later than it; the request names its first day.
const FROM1 = {
  es: "Reserva 2 noches para 2 adultos en las primeras fechas libres desde el 1 de diciembre de 2026 en el Hotel Salamanca.",
  en: "Book 2 nights for 2 adults at Hotel Salamanca on the first free dates from 1 December 2026.",
  ru: "Забронируй 2 ночи для 2 взрослых в Отеле Саламанка на первые свободные даты с 1 декабря 2026.",
  ja: "ホテル・サラマンカで2026年12月1日以降の最初の空いている日程で大人2名、2泊を予約して。"
} as const

test("57: a request that names its first day starts the window there, not today — the plan's later day moved to it (four scripts)", () => {
  for (const lang of Object.keys(L) as Lang[]) {
    const b = { kind: "stay", date: "2026-12-02", dateEnd: "2026-12-04", window: "first_free", personal: false, from: "09:00", until: "21:00", minutes: 15 } as unknown as PlanBooking
    startToday(b, "2026-11-20", FROM1[lang], lang)
    assert.deepEqual([b.date, b.dateEnd], ["2026-12-01", "2026-12-03"], lang)
    // The request's own first day as the plan's: kept.
    const same = { ...b, date: "2026-12-01", dateEnd: "2026-12-03" } as PlanBooking
    startToday(same, "2026-11-20", FROM1[lang], lang)
    assert.equal(same.date, "2026-12-01", lang)
  }
})
