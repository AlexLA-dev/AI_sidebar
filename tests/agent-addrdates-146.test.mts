// Round 146, the director's decisions 25 and 26.
// 26: the page's own address carries the days (or nights, or people): recognised by value — equal to what the page's
// controls show, or ISO — never by a parameter's name; set_dates changes only those values, goes there in the task's tab
// (same site, a GET, the usual checks), and the page's controls must then show them, or the site goes back to its
// controls for the task. Never on a details, payment or confirmation step.
// 25: a date mismatch — at set_dates, or at the check before the booking's press — is repaired by the device once; still
// wrong, the model hears both sets of days and the question passes.
import assert from "node:assert/strict"
import { test } from "node:test"

import { addressPage, addressWithDates } from "../src/shared/agent/addrdates.ts"
import { drive, newState, type ActReply, type AgentState, type RunnerIO } from "../src/shared/agent/runner.ts"
import type { TaskPlan } from "../src/shared/agent/taskplan.ts"
import type { MapItem, PageMap, ToolCall } from "../src/shared/agent/types.ts"

const map = (url: string, items: Partial<MapItem>[] = [], over: Partial<PageMap> = {}): PageMap => ({ url, title: "Stays", lang: "en", more: 0, part: 1, parts: 1, forms: [], text: "Stays in Paris",
  items: items.map((i, n) => ({ id: String(n + 1), role: "textbox", label: "", ...i })) as MapItem[], ...over }) as PageMap
const STAY = { date: "2026-12-04", end: "2026-12-06", nights: 2 }

// (Round 146's gate: an address day is the page's only when the page shows it set — here its two date controls.)
const shownAt = (url: string, ...days: string[]) => map(url, days.map((d, n) => ({ role: "button", label: n ? "Check-out" : "Check-in", value: d })))

test("26: ISO days in the query, changed alone; everything else kept", () => {
  const ch = addressWithDates(shownAt("https://stays.example/search?city=Paris&checkin=2026-12-01&checkout=2026-12-03&adults=2&sort=price", "2026-12-01", "2026-12-03"), STAY)
  assert.equal(ch?.url, "https://stays.example/search?city=Paris&checkin=2026-12-04&checkout=2026-12-06&adults=2&sort=price")
  assert.deepEqual(ch?.changed, ["checkin 2026-12-01 → 2026-12-04", "checkout 2026-12-03 → 2026-12-06"])
  // (By value, never by name: the same days under any names, compact ISO too, and in the path.)
  assert.equal(addressWithDates(shownAt("https://stays.example/s?a=2026-12-01&b=2026-12-03", "2026-12-01", "2026-12-03"), STAY)?.url, "https://stays.example/s?a=2026-12-04&b=2026-12-06")
  assert.equal(addressWithDates(shownAt("https://stays.example/s?d1=20261201&d2=20261203", "2026-12-01", "2026-12-03"), STAY)?.url, "https://stays.example/s?d1=20261204&d2=20261206")
  assert.equal(addressWithDates(shownAt("https://stays.example/hotels/paris/2026-12-01/2026-12-03", "2026-12-01", "2026-12-03"), STAY)?.url, "https://stays.example/hotels/paris/2026-12-04/2026-12-06")
  assert.equal(addressWithDates(shownAt("https://stays.example/s?checkin=2026-12-04&checkout=2026-12-06", "2026-12-04", "2026-12-06"), STAY), null, "nothing to change")
  assert.equal(addressWithDates(map("https://stays.example/s?city=Paris"), STAY), null, "no days in it")
  assert.equal(addressWithDates(map("https://blog.example/2019-05-01/paris"), STAY), null, "a day a year off isn't the stay's")
  // (The gate's rule: days the page doesn't confirm — no control or text shows them set — aren't the page's: not used.)
  assert.equal(addressWithDates(map("https://stays.example/s?a=2026-12-01&b=2026-12-03"), STAY), null, "not confirmed on the page")
})

test("26: local formats in four scripts — recognised only as the page's own controls show them now", () => {
  const cases: Array<[string, string, string, string]> = [
    ["en (US)", "12/01/2026", "12/03/2026", "https://stays.example/s?in=12%2F04%2F2026&out=12%2F06%2F2026"],
    ["ru", "01.12.2026", "03.12.2026", "https://stays.example/s?in=04.12.2026&out=06.12.2026"],
    ["ja", "2026/12/01", "2026/12/03", "https://stays.example/s?in=2026%2F12%2F04&out=2026%2F12%2F06"],
    ["ar", "01/12/2026", "03/12/2026", "https://stays.example/s?in=04%2F12%2F2026&out=06%2F12%2F2026"]
  ]
  for (const [name, a, b, want] of cases) {
    const m = map(`https://stays.example/s?in=${encodeURIComponent(a)}&out=${encodeURIComponent(b)}`, [{ label: "Check-in", value: a }, { label: "Check-out", value: b }], { lang: name.slice(0, 2) })
    assert.equal(addressWithDates(m, STAY)?.url, want, name)
    // Not shown by a control: not read in that format.
    assert.equal(addressWithDates(map(m.url), STAY), null, `${name}, no control showing it`)
  }
})

test("26: nights beside one date; people split in two values (adults changed, children kept)", () => {
  const n = addressWithDates(map("https://stays.example/s?date=2026-12-01&n=2", [{ role: "button", label: "Check-in", value: "2026-12-01" }], { text: "Stays in Paris · 2 nights" }), { date: "2026-12-04", end: "2026-12-07", nights: 3 })
  assert.equal(n?.url, "https://stays.example/s?date=2026-12-04&n=3")
  const p = addressWithDates(map("https://stays.example/s?in=2026-12-01&out=2026-12-03&a=1&c=0", [{ role: "button", label: "Check-in", value: "2026-12-01" }, { role: "button", label: "Check-out", value: "2026-12-03" }, { role: "combobox", label: "Adults", value: "1" }]), { ...STAY, people: 2 })
  assert.equal(p?.url, "https://stays.example/s?in=2026-12-04&out=2026-12-06&a=2&c=0")
})

test("26: a details, payment or confirmation step's address is never changed", () => {
  assert.equal(addressPage(map("https://stays.example/book?in=2026-12-01"), true), false, "personal fields: a details step")
  assert.equal(addressPage(map("https://stays.example/pay?in=2026-12-01", [], { pay: true }), false), false)
  assert.equal(addressPage(map("https://stays.example/step?in=2026-12-01", [], { funnel: true } as never), false), false)
  assert.equal(addressPage(map("https://stays.example/search?in=2026-12-01"), false), true)
})

// A stay list whose picker needs its own search and whose address carries the days.
function stand(obeys: boolean, url = "https://stays.example/search?city=Paris&checkin=2026-12-01&checkout=2026-12-03") {
  let at = url
  const opened: string[] = []
  const acted: ToolCall[] = []
  const page = (): PageMap => {
    const q = new URL(at).searchParams
    const [a, b] = obeys ? [q.get("checkin") ?? "", q.get("checkout") ?? ""] : ["2026-12-01", "2026-12-03"]
    return map(at, [{ role: "button", label: `Check-in ${a}`, value: a }, { role: "button", label: `Check-out ${b}`, value: b }, { role: "link", label: "Hotel Le Marais", href: "/hotel/1" }])
  }
  return { opened, acted, page, io: (replies: ActReply[]): RunnerIO => ({
    map: async () => page(), waitPage: async () => {},
    act: async (c: ToolCall) => { acted.push(c); return { ok: true, note: "nothing changed on the page" } },
    open: async (u: string) => { opened.push(u); at = u },
    ask: async () => replies.shift() ?? { ok: true, call: { tool: "done", summary: "ok" }, verdict: { cls: "free", reason: "read" } },
    save: async () => {}, entries: async () => [], policy: { amazon: true }, maxSteps: 6
  } as unknown as RunnerIO) }
}
const stay = (): AgentState => {
  const s = newState("t26", "Book a room in Paris for 4–6 December", "en", "https://stays.example/search")
  s.plan = { steps: [], questions: [], perms: [], self: [], prices: [], approved: true, booking: { kind: "stay", date: "2026-12-04", dateEnd: "2026-12-06", personal: true, from: "09:00", until: "21:00", minutes: 0 } } as unknown as TaskPlan
  return s
}
const setDatesCall = (): ActReply => ({ ok: true, call: { tool: "set_dates", date: "2026-12-04", why: "" }, verdict: { cls: "free", reason: "read" }, target: null })

test("26: in a run — set_dates goes through the list's address in one step, and the page shows the days", async () => {
  const s = stand(true)
  const st = await drive(stay(), s.io([setDatesCall()]))
  assert.deepEqual(s.opened, ["https://stays.example/search?city=Paris&checkin=2026-12-04&checkout=2026-12-06"])
  assert.equal(s.acted.length, 0, "no control pressed")
  assert.ok(st.log.some((l) => /^the device went to the day itself: the device set the dates through the page's own address \(checkin 2026-12-01 → 2026-12-04; checkout 2026-12-03 → 2026-12-06\)/.test(l.result ?? "") || /set the dates through the page's own address/.test(l.result ?? "")), st.log.map((l) => l.result).join(" | "))
})

test("26: a page that ignores the changed address — back to its controls, and the address isn't tried again on that site", async () => {
  const s = stand(false)
  const st = await drive(stay(), s.io([setDatesCall(), setDatesCall()]))
  assert.equal(s.opened.length, 1, "tried once")
  assert.deepEqual(st.addressOff, ["stays.example"])
  assert.ok(!st.log.some((l) => /through the page's own address/.test(l.result ?? "")), "never said it set them")
})

// Decision 25 at the booking's press: a details page whose date fields keep other days.
function detailsPage(keeps: () => [string, string]) {
  const acted: ToolCall[] = []
  const page = (): PageMap => {
    const [a, b] = keeps()
    return map("https://stays.example/book/1", [
      { label: "Check-in", type: "date", value: a }, { label: "Check-out", type: "date", value: b },
      { label: "Name", lock: "personal", value: "Alex Test" }, { role: "button", label: "Book", type: "submit", form: 0 }
    ], { forms: [{ n: 0, fillable: true }] } as never)
  }
  return { acted, page }
}

test("25: the page shows other days at the booking's press — the device sets them again once; the page takes them: press again", async () => {
  let days: [string, string] = ["2026-12-01", "2026-12-03"]
  const d = detailsPage(() => days)
  const io = {
    map: async () => d.page(), waitPage: async () => {},
    act: async (c: ToolCall) => {
      d.acted.push(c)
      if (c.tool === "type" && c.id === "1") days = [c.text ?? "", days[1]]
      if (c.tool === "type" && c.id === "2") days = [days[0], c.text ?? ""]
      return { ok: true, note: "typed" }
    },
    ask: async () => ({ ok: true, call: { tool: "click", id: "4", why: "" }, verdict: { cls: "confirm", reason: "submit" }, target: 'button "Book"' }),
    save: async () => {}, entries: async () => [], policy: { amazon: true }, maxSteps: 3
  } as unknown as RunnerIO
  const st = await drive(stay(), io)
  assert.ok(st.log.some((l) => /^refused: the page showed other days .* so the device set them again itself .* the page now shows the asked days/.test(l.result ?? "")), st.log.map((l) => l.result).join(" | "))
  assert.deepEqual(days, ["2026-12-04", "2026-12-06"])
  assert.equal(st.status, "confirm", "the next press is the booking's card")
})

test("25: a page that never takes them — no press, the model hears both sets of days, and the question passes", async () => {
  const d = detailsPage(() => ["2026-12-01", "2026-12-03"])
  const replies: ActReply[] = [
    { ok: true, call: { tool: "click", id: "4", why: "" }, verdict: { cls: "confirm", reason: "submit" }, target: 'button "Book"' },
    { ok: true, call: { tool: "ask_user", question: "The page keeps 1–3 December, not 4–6. What should I do?", why: "" }, verdict: { cls: "free", reason: "read" }, target: null }
  ]
  const io = {
    map: async () => d.page(), waitPage: async () => {}, act: async (c: ToolCall) => { d.acted.push(c); return { ok: true, note: "typed" } },
    ask: async () => replies.shift() ?? { ok: true, call: { tool: "done", summary: "x" }, verdict: { cls: "free", reason: "read" } },
    save: async () => {}, entries: async () => [], policy: { amazon: true }, maxSteps: 4
  } as unknown as RunnerIO
  const st = await drive(stay(), io)
  const line = st.log.find((l) => /^refused: the page doesn't show this stay's dates set/.test(l.result ?? ""))?.result ?? ""
  assert.match(line, /the page shows «Check-in» shows 2026-12-01, the booking's days are .*4.* to .*6.*; the device set them again once/, st.log.map((l) => l.result).join(" | "))
  assert.ok(!d.acted.some((c) => c.id === "4"), "never pressed")
  assert.equal(st.status, "asked")
})

import { setDates } from "../src/shared/agent/setdates.ts"

test("25: a page that keeps its old days until its own apply — the typed field isn't «shown» while its date field shows others", async () => {
  let typed = "2026-12-01"
  let applied = "2026-12-01"
  const page = () => map("https://tables.example/book", [{ label: "Date", type: "date", value: typed }, { label: "Your date", value: applied }, { role: "button", label: "Apply" }, { role: "button", label: "19:00" }])
  const r = await setDates({ date: "2026-12-04", from: "17:00", until: "21:00", byDays: false }, {
    map: async () => page(),
    press: async (i) => { if (i.label === "Apply") applied = typed; return "done" },
    type: async (_i, t) => { typed = t; return "done" },
    stopped: async () => false
  })
  assert.equal(applied, "2026-12-04", r.line)
})
