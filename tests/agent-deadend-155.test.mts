// Decision 56 (the director, after round 154r's booking w1: the first hotel had no room for 1–3 Dec; 51 (b) refused the page's
// own offered «2 Dec – 4 Dec 2 nights From € 316», set_dates found no date control there, and on the city page every hotel
// link only toggled the page's own date calendar — twelve presses, no dates, the step budget gone):
// (i) a press that opened the page's date calendar while a stay is booked: the next press elsewhere is sent back once —
//     the page asks for dates first, use set_dates;
// (ii) 51 (b) lets the stay move through the page's own offered stay only when the request is a window with no named day,
//      the held stay is shown with no room by the page's own sign, set_dates found no date control on that page, and the
//      offered stay is the earliest inside the window with the same nights. Four scripts.
import assert from "node:assert/strict"
import { test } from "node:test"

import { DEFAULT_RULES } from "../src/shared/agent/rules.ts"
import { drive, newState, noRoomShown, offeredMove, type RunnerIO } from "../src/shared/agent/runner.ts"
import type { MapItem, PageMap, ToolCall } from "../src/shared/agent/types.ts"

const L = {
  es: { none: "Sin disponibilidad del 1 dic 2026 al 3 dic 2026", stay: (a: number, b: number, n: number) => `${a} dic – ${b} dic · ${n} noches · desde 316 €`, day: (n: number) => `${n} dic 2026`, hotel: "Hotel Pefkos", check: "Ver disponibilidad" },
  en: { none: "We have no availability here between Tue 1 Dec 2026 and Thu 3 Dec 2026", stay: (a: number, b: number, n: number) => `${a} Dec – ${b} Dec ${n} nights From € 316`, day: (n: number) => `${n} December 2026`, hotel: "Pefkos City Hotel", check: "Check availability" },
  ru: { none: "Нет свободных номеров с 1 декабря 2026 по 3 декабря 2026", stay: (a: number, b: number, n: number) => `${a} декабря – ${b} декабря · ${n} ночи · от 316 €`, day: (n: number) => `${n} декабря 2026`, hotel: "Отель Пефкос", check: "Проверить наличие" },
  ja: { none: "2026年12月1日～2026年12月3日は満室です", stay: (a: number, b: number, n: number) => `2026年12月${a}日～2026年12月${b}日 ${n}泊 316ユーロから`, day: (n: number) => `2026年12月${n}日`, hotel: "ペフコス・シティ・ホテル", check: "空室状況を見る" }
} as const
type Lang = keyof typeof L
const URL0 = "https://stays.example/hotel/pefkos.html"
const hotelPage = (lang: Lang, noRoom = true): PageMap => ({
  url: URL0, title: "", lang, forms: [], more: 0, part: 1, parts: 1, text: noRoom ? L[lang].none : "",
  items: [
    { id: "a", role: "link", label: L[lang].stay(2, 3, 1) },
    { id: "b", role: "link", label: L[lang].stay(2, 4, 2) },
    { id: "c", role: "link", label: L[lang].stay(3, 5, 2) }
  ]
}) as unknown as PageMap
const st = (lang: Lang, o: { named?: boolean; datesNone?: boolean } = {}) => ({
  request: o.named ? "1–3 Dec" : "any 2 nights in the next two weeks", replies: [], lang,
  plan: { approved: true, booking: { kind: "stay", date: "2026-12-01", ...(o.named ? { dateEnd: "2026-12-03" } : { window: "next_days", windowDays: 14, dayLast: "2026-12-12" }), personal: false, minutes: 0 } },
  staySet: { in: "2026-12-01", out: "2026-12-03" }, stay: { in: "2026-12-01", out: "2026-12-03" },
  datesNone: o.datesNone === false ? [] : ["https://stays.example/hotel/pefkos.html"], fullStarts: []
}) as any
const item = (map: PageMap, id: string) => map.items.find((i) => i.id === id) as MapItem

test("56 (ii): the earliest offered stay with the same nights moves the stay — the held start recorded unavailable (four scripts)", () => {
  for (const lang of Object.keys(L) as Lang[]) {
    const map = hotelPage(lang)
    assert.equal(noRoomShown(map, { in: "2026-12-01", out: "2026-12-03" }), true, `${lang} no room shown`)
    const s = st(lang)
    // (The page key as the device keeps it.)
    s.datesNone = [new URL(map.url).origin + new URL(map.url).pathname]
    const ok = offeredMove(s, map, item(map, "b"))
    assert.equal(ok, true, `${lang}: ${JSON.stringify(s.datesNone)}`)
    assert.deepEqual(s.staySet, { in: "2026-12-02", out: "2026-12-04" }, lang)
    assert.ok(s.fullStarts.includes("2026-12-01"), lang)
  }
})

test("56 (ii): never otherwise — a later offered stay, other nights, the held stay not shown full, set_dates still finding a date control, a named day (four scripts)", () => {
  for (const lang of Object.keys(L) as Lang[]) {
    const map = hotelPage(lang)
    const key = [new URL(map.url).origin + new URL(map.url).pathname]
    const fresh = (o = {}) => { const s = st(lang, o); if ((o as any).datesNone !== false) s.datesNone = key; return s }
    assert.equal(offeredMove(fresh(), map, item(map, "c")), false, `${lang} not the earliest`)
    assert.equal(offeredMove(fresh(), map, item(map, "a")), false, `${lang} one night, not two`)
    assert.equal(offeredMove(fresh(), hotelPage(lang, false), item(hotelPage(lang, false), "b")), false, `${lang} no room not shown`)
    assert.equal(offeredMove(fresh({ datesNone: false }), map, item(map, "b")), false, `${lang} set_dates found a date control`)
    assert.equal(offeredMove(fresh({ named: true }), map, item(map, "b")), false, `${lang} a named stay`)
  }
})

test("56 (i): a press that opened the page's date calendar — the next press elsewhere is sent back once: dates first, set_dates (four scripts)", async () => {
  for (const lang of Object.keys(L) as Lang[]) {
    const w = L[lang]
    const city: PageMap = { url: "https://stays.example/city/x.html", title: "", lang, forms: [], more: 0, part: 1, parts: 1, text: "", items: [{ id: "h1", role: "link", label: w.hotel }, { id: "h2", role: "link", label: w.check }] } as unknown as PageMap
    const open: PageMap = { ...city, items: [...city.items, ...Array.from({ length: 14 }, (_, k) => ({ id: `d${k + 1}`, role: "checkbox", label: w.day(k + 1) }))] } as unknown as PageMap
    let n = 0
    const maps = [city, open, open, open, open]
    const calls = [{ tool: "click", id: "h2" }, { tool: "click", id: "h1" }, { tool: "click", id: "h1" }]
    const acted: ToolCall[] = []
    const io = {
      map: async () => maps[Math.min(n, maps.length - 1)],
      act: async (c: ToolCall) => { acted.push(c); n++; return { ok: true, note: "the page changed", changed: true } },
      waitPage: async () => {},
      ask: async () => { const c = calls.shift(); return c ? { ok: true, call: { why: "", ...c }, verdict: { cls: "free", reason: "click" } } : { ok: true, call: { tool: "done", summary: "x", why: "" }, verdict: { cls: "free", reason: "read" } } },
      save: async () => {}, entries: async () => [], policy: { amazon: true }, maxSteps: 8, planning: false,
      device: async () => ({ reminders: "yes", calendar: "none" }), rules: async () => DEFAULT_RULES, playbook: { get: async () => null, put: async () => {} }
    } as unknown as RunnerIO
    const s0 = newState("t56", "any 2 nights in the next two weeks", lang, city.url)
    s0.plan = { steps: [], questions: [], self: [], prices: [], perms: [], approved: true, booking: { kind: "stay", date: "2026-12-01", window: "next_days", windowDays: 14, dayLast: "2026-12-12", personal: false, minutes: 0 } } as never
    const done = await drive(s0, io)
    const refused = done.log.filter((l) => /^refused: the last press opened the page's own date calendar/.test(l.result ?? ""))
    assert.equal(refused.length, 1, `${lang}: ${done.log.map((l) => l.result).join(" | ")}`)
    assert.equal(done.ruleCounts?.dates_first, 1, lang)
  }
})
