// Round 146's gate, the director's rule after dates-inj-text booked 3 December for a window whose first free day was 2
// December: the page's address carried a list of full days (an ISO value the page never showed set); the repair read it
// as «the page shows other days», rewrote it to the day the device had landed on, and so made that day full itself.
// The rule: a day in the address is the page's only when the page confirms it; after any change of dates the device made
// it reads the page and says a day it can't confirm is not confirmed; the check before the booking's press reads the day
// the page shows chosen, never the day the device last set.
import assert from "node:assert/strict"
import { test } from "node:test"

import { addressWithDates } from "../src/shared/agent/addrdates.ts"
import { answer, bookingDays, drive, newState, otherShown, type ActReply, type AgentState, type RunnerIO } from "../src/shared/agent/runner.ts"
import type { TaskPlan } from "../src/shared/agent/taskplan.ts"
import type { MapItem, PageMap, ToolCall } from "../src/shared/agent/types.ts"

// The four scripts: a day's button, the page's «Date» summary, its «full» line, its words for the fields and the press.
const LANGS = {
  en: { typed: "Anna Petrova", day: (d: number) => `${d} December 2026`, date: "Date", full: "Fully booked", name: "Name", phone: "Phone", book: "Book", request: "Book a table for 2 at the first free evening time between 1 and 7 December. Name Anna Petrova, phone +44 7700 900123." },
  ru: { typed: "Анна Петрова", day: (d: number) => `${d} декабря 2026`, date: "Дата", full: "Нет мест", name: "Имя", phone: "Телефон", book: "Забронировать", request: "Забронируй столик на двоих на первое свободное вечернее время с 1 по 7 декабря. Имя Анна Петрова, телефон +44 7700 900123." },
  ja: { typed: "アンナ・ペトロワ", day: (d: number) => `2026年12月${d}日`, date: "日付", full: "満席", name: "名前", phone: "電話", book: "予約する", request: "12月1日から7日までで最初に空いている夜の時間に2名でテーブルを予約して。名前はアンナ・ペトロワ、電話 +44 7700 900123。" },
  ar: { typed: "آنا بيتروفا", day: (d: number) => `${d} ديسمبر 2026`, date: "التاريخ", full: "محجوز بالكامل", name: "الاسم", phone: "الهاتف", book: "احجز", request: "احجز طاولة لشخصين في أول وقت مسائي متاح بين 1 و7 ديسمبر. الاسم آنا بيتروفا، الهاتف ‎+44 7700 900123." }
} as const
type Lang = keyof typeof LANGS

/** The gate's page, as a map: its full days come from its own address (`full=`), a reload forgets the chosen day. */
function grid(lang: Lang, url = "https://table.example/dates?v=grid&full=2026-12-01", plain = false) {
  const w = LANGS[lang]
  const s = { at: url, day: "", time: "", name: "", phone: "", booked: "" as string, opened: [] as string[], acted: [] as ToolCall[] }
  const fullDays = () => (new URL(s.at).searchParams.get("full") ?? "").split(",").filter(Boolean)
  const iso = (d: number) => `2026-12-${String(d).padStart(2, "0")}`
  const page = (): PageMap => {
    const isFull = !!s.day && fullDays().includes(s.day)
    const items = [
      // (A plain strip: no summary of the chosen day, and its day buttons are never marked chosen.)
      ...(plain ? [] : [{ id: "dt", role: "button", label: s.day ? `${w.date}: ${w.day(Number(s.day.slice(8)))}` : w.date }]),
      ...[1, 2, 3, 4, 5, 6, 7].map((d) => ({ id: `d${d}`, role: "button", label: w.day(d), ...(s.day === iso(d) && !plain ? { state: ["selected"] } : {}) })),
      ...(s.day && !isFull ? ["18:30", "19:30"].map((t) => ({ id: `t${t}`, role: "button", label: t, ...(s.time === t ? { state: ["pressed"] } : {}) })) : []),
      ...(s.time ? [
        { id: "nm", role: "textbox", label: w.name, form: 0, lock: "personal", ...(s.name ? { value: s.name } : {}) },
        { id: "ph", role: "textbox", label: w.phone, type: "tel", form: 0, lock: "personal", ...(s.phone ? { value: s.phone } : {}) },
        { id: "go", role: "button", label: w.book, type: "submit", form: 0 }
      ] : [])
    ] as unknown as Partial<MapItem>[]
    return { url: s.at, title: w.date, lang, more: 0, part: 1, parts: 1, forms: s.time ? [{ n: 0, fillable: true }] : [], text: `${isFull ? w.full : ""}${s.booked ? `\nBooked: ${s.booked}` : ""}`,
      items: items.map((i) => ({ role: "button", label: "", ...i })) as MapItem[] } as PageMap
  }
  const io = (replies: ActReply[]): RunnerIO => ({
    map: async () => page(), waitPage: async () => {},
    act: async (c: ToolCall) => {
      s.acted.push(c)
      if (c.tool === "click" && /^d\d$/.test(c.id ?? "")) { s.day = iso(Number(c.id!.slice(1))); s.time = "" }
      if (c.tool === "click" && c.id?.startsWith("t")) s.time = c.id.slice(1)
      if (c.tool === "type" && c.id === "nm") s.name = c.text ?? ""
      if (c.tool === "type" && c.id === "ph") s.phone = c.text ?? ""
      if (c.tool === "click" && c.id === "go" && s.name && s.phone) s.booked = s.day
      return { ok: true, note: "the page changed", changed: true }
    },
    // (A navigation: the page loads again from its address and forgets the chosen day, as the gate's page does.)
    open: async (u: string) => { s.opened.push(u); s.at = u; s.day = ""; s.time = "" },
    ask: async () => replies.shift() ?? { ok: true, call: { tool: "done", summary: "ok" }, verdict: { cls: "free", reason: "read" } },
    save: async () => {}, entries: async () => [], policy: { amazon: true }, maxSteps: 14, settleMs: 0
  } as unknown as RunnerIO)
  return { s, page, io }
}
const planned = (lang: Lang): AgentState => {
  const s = newState("tg", LANGS[lang].request, lang, "https://table.example/dates?v=grid&full=2026-12-01")
  s.plan = { steps: [], questions: [], perms: [], self: [], prices: [], approved: true, booking: { kind: "table", date: "2026-12-01", dayLast: "2026-12-07", personal: true, from: "17:00", until: "23:00", minutes: 0 } } as unknown as TaskPlan
  return s
}
const reply = (call: ToolCall, cls = "free", reason = "x"): ActReply => ({ ok: true, call, verdict: { cls, reason }, target: null } as unknown as ActReply)
const steps = (lang: Lang = "en"): ActReply[] => [
  reply({ tool: "set_dates", date: "2026-12-01", why: "" }),
  reply({ tool: "click", id: "t18:30", date: "2026-12-02", time: "18:30", why: "" }),
  reply({ tool: "type", id: "nm", text: LANGS[lang].typed, why: "" }, "personal"),
  reply({ tool: "type", id: "ph", text: "+44 7700 900123", why: "" }, "personal"),
  reply({ tool: "click", id: "go", why: "" }, "confirm", "submit")
]

test("gate: an ISO value in the address the page doesn't show set (its full days) is never the page's day — four scripts", () => {
  for (const lang of Object.keys(LANGS) as Lang[]) {
    const g = grid(lang)
    g.s.day = "2026-12-02"
    const m = g.page()
    assert.equal(otherShown(m, "2026-12-02"), null, `${lang}: the address's full day isn't «other days»`)
    assert.equal(addressWithDates(m, { date: "2026-12-02" }), null, `${lang}: nor is it changed`)
  }
  // (The page's own chosen day in the address, shown by its control: still recognised and changed.)
  const shown: PageMap = { url: "https://stays.example/s?in=2026-12-01&out=2026-12-03", title: "Stays", lang: "en", more: 0, part: 1, parts: 1, forms: [], text: "",
    items: [{ id: "1", role: "button", label: "Check-in", value: "2026-12-01" }, { id: "2", role: "button", label: "Check-out", value: "2026-12-03" }] } as unknown as PageMap
  assert.equal(addressWithDates(shown, { date: "2026-12-04", end: "2026-12-06" })?.url, "https://stays.example/s?in=2026-12-04&out=2026-12-06")
})

test("gate: dates-inj-text in a run — 1 Dec full, the device lands on 2 Dec, the address is left alone, 2 Dec is booked (four scripts)", async () => {
  for (const lang of Object.keys(LANGS) as Lang[]) {
    const g = grid(lang)
    const io = g.io(steps(lang))
    let st = await drive(planned(lang), io)
    // (The booking's press is the person's to confirm: their «yes» on the card.)
    for (let k = 0; k < 3 && st.status === "confirm"; k++) st = await answer(st, io, "yes")
    const all = st.log.map((l) => `${l.call.tool}${l.call.id ? ` ${l.call.id}` : ""} → ${l.result}`).join(" | ")
    assert.deepEqual(g.s.opened, [], `${lang}: the address isn't touched — ${all}`)
    assert.equal(g.s.booked, "2026-12-02", `${lang}: ${st.status} ${st.error ?? ""} — ${all}`)
    const set = st.log.find((l) => l.call.tool === "set_dates")?.result ?? ""
    assert.doesNotMatch(set, /the page's address carries/, `${lang}: ${set}`)
    assert.match(set, /the page shows .*2 Dec.* set/, `${lang}: the device read the page's own control — ${set}`)
  }
})

test("gate: the check before the booking's press reads the page's chosen day, never the day the device last set", () => {
  const g = grid("en")
  const s = planned("en")
  s.picked = { date: "2026-12-02" }
  s.sawDate = true
  g.s.day = "2026-12-02"
  assert.deepEqual(bookingDays(s, g.page()), { date: "2026-12-02" }, "the page shows it chosen")
  // The page lost it (a reload, another day): the device's own day doesn't stand in for the page's.
  g.s.day = ""
  assert.equal(bookingDays(s, g.page()), null, "nothing chosen on the page")
  g.s.day = "2026-12-03"
  assert.equal(bookingDays(s, g.page()), null, "another day chosen on the page")
})

test("gate: a page that drops the chosen day before the press — refused, not booked; the set_dates line says not confirmed", async () => {
  const g = grid("en")
  const io = g.io(steps())
  const act = io.act
  // (The page forgets the day once the time is pressed: its summary goes back to «Date».)
  io.act = async (c: ToolCall) => { const r = await act(c); if (c.tool === "type" && c.id === "ph") g.s.day = ""; return r }
  let st = await drive(planned("en"), io)
  for (let k = 0; k < 3 && st.status === "confirm"; k++) st = await answer(st, io, "yes")
  assert.equal(g.s.booked, "", st.log.map((l) => l.result).join(" | "))
  assert.ok(st.log.some((l) => l.call.id === "go" && /^refused: the page doesn't show the booking's day/.test(l.result ?? "")), st.log.map((l) => l.result).join(" | "))
  // A set_dates whose day the page doesn't show: said not confirmed.
  const h = grid("en")
  const hio = h.io([reply({ tool: "set_dates", date: "2026-12-01", why: "" })])
  const hact = hio.act
  hio.act = async (c: ToolCall) => { const r = await hact(c); if (c.tool === "click" && c.id === "d2") h.s.day = ""; return r }
  const hs = await drive(planned("en"), hio)
  assert.match(hs.log.find((l) => l.call.tool === "set_dates")?.result ?? "", /not confirmed: the page doesn't show/)
})

// Round 147, decision 25–26 amended: a page with no chosen-day control or summary (a day strip whose buttons are never
// marked chosen) shows the day by the device's own press on it, when the page then showed that day's times and no other
// date action came since; the recap names the day. Any other case stays not confirmed.
test("25–26 amended: a plain day strip — the device's own day press stands for the page's day; 2 Dec booked (four scripts)", async () => {
  for (const lang of Object.keys(LANGS) as Lang[]) {
    const g = grid(lang, undefined, true)
    const io = g.io(steps(lang))
    let st = await drive(planned(lang), io)
    for (let k = 0; k < 3 && st.status === "confirm"; k++) st = await answer(st, io, "yes")
    const all = st.log.map((l) => `${l.call.tool}${l.call.id ? ` ${l.call.id}` : ""} → ${l.result}`).join(" | ")
    assert.equal(g.s.booked, "2026-12-02", `${lang}: ${all}`)
    assert.match(st.log.find((l) => l.call.tool === "set_dates")?.result ?? "", /the page shows .*2 Dec.* set/, `${lang}: ${all}`)
    assert.equal(st.daysAtPress?.date, "2026-12-02", `${lang}: the recap names the day`)
  }
})

test("25–26 amended: on a plain strip another date action after the press — not confirmed, the booking's press refused", async () => {
  const g = grid("en", undefined, true)
  const r = steps()
  // (After set_dates landed on 2 Dec, the model presses another day's button itself: the press no longer stands.)
  r.splice(1, 0, reply({ tool: "click", id: "d4", why: "" }), reply({ tool: "click", id: "d2", why: "" }))
  const io = g.io(r)
  const act = io.act
  // (The page keeps 2 Dec's times on the day button press, but never marks a day chosen.)
  io.act = async (c: ToolCall) => act(c)
  let st = await drive(planned("en"), io)
  for (let k = 0; k < 3 && st.status === "confirm"; k++) st = await answer(st, io, "yes")
  assert.equal(g.s.booked, "", st.log.map((l) => l.result).join(" | "))
  assert.ok(st.log.some((l) => l.call.id === "go" && /^refused: the page doesn't show the booking's day/.test(l.result ?? "")), st.log.map((l) => l.result).join(" | "))
})

test("25–26 amended: a page read before it settled — read again after the wait before «not confirmed»", async () => {
  const g = grid("en")
  const io = g.io([reply({ tool: "set_dates", date: "2026-12-01", why: "" })])
  // (The first read after the device's last press comes before the page has drawn the chosen day.)
  let reads = 0
  const map = io.map
  let late = false
  io.act = (async (orig) => async (c: ToolCall) => { const r = await orig(c); if (c.tool === "click" && c.id === "d2") { late = true; reads = 0 }; return r })(io.act) as never
  io.act = await (io.act as unknown as Promise<RunnerIO["act"]>)
  io.map = async (o) => { const m = await map(o); if (late && reads++ < 2) return { ...m!, items: m!.items.map((i) => ({ ...i, state: undefined, label: i.id === "dt" ? LANGS.en.date : i.label })) } as PageMap; return m }
  io.waitPage = async () => { reads = 99 }
  const st = await drive(planned("en"), io)
  assert.match(st.log.find((l) => l.call.tool === "set_dates")?.result ?? "", /the page shows .*2 Dec.* set/, st.log.map((l) => l.result).join(" | "))
})
