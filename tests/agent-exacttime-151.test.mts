// Round 151's head, the director's decision 50 (round 151's gate: «alle 15:00» with only 14:00 free on the day, and 7 of 18
// runs booked 14:00 — the plan's window widened the named time by the rules' hour, «rientra nell'ora di scarto consentita»):
// a named time is exact unless the person's own words loosen it. The device decides, whatever the plan's from and until say;
// another time is refused and the person asked with the page's nearest free times. Four scripts (Latin, Japanese).
import assert from "node:assert/strict"
import { test } from "node:test"

import { DEFAULT_RULES } from "../src/shared/agent/rules.ts"
import { boundWhy, drive, exactTime, newState, type RunnerIO } from "../src/shared/agent/runner.ts"
import type { PlanBooking } from "../src/shared/agent/taskplan.ts"
import type { MapItem, PageMap, ToolCall } from "../src/shared/agent/types.ts"

const R = {
  es: { exact: "Reserva un peinado el martes 8 de diciembre a las 15:00", approx: "Reserva un peinado el martes 8 de diciembre hacia las 15:00" },
  it: { exact: "Prenota una piega martedì 8 dicembre alle 15:00", approx: "Prenota una piega martedì 8 dicembre verso le 15:00" },
  fr: { exact: "Réserve un brushing le mardi 8 décembre à 15:00", approx: "Réserve un brushing le mardi 8 décembre vers 15:00" },
  ja: { exact: "12月8日(火)15:00にブローを予約して", approx: "12月8日(火)15:00頃にブローを予約して" }
} as const
const booking = (): PlanBooking => ({ kind: "appointment", date: "2026-12-08", from: "14:00", until: "16:00", at: "15:00", personal: false, minutes: 45 }) as PlanBooking

test("50: a named time is exact — the window is that time, another time refused (four scripts)", () => {
  for (const [lang, r] of Object.entries(R)) {
    const b = booking()
    exactTime(b, r.exact)
    assert.deepEqual([b.atExact, b.from, b.until], [true, "15:00", "15:00"], lang)
    assert.match(boundWhy(b, "14:00") ?? "", /isn't the time the request names \(15:00, exactly\)/, lang)
    assert.equal(boundWhy(b, "15:00"), null, lang)
  }
})

test("50: a word of approximation keeps the rules' slack (four scripts)", () => {
  for (const [lang, r] of Object.entries(R)) {
    const b = booking()
    exactTime(b, r.approx)
    assert.deepEqual([!!b.atExact, b.from, b.until], [false, "14:00", "16:00"], lang)
    assert.equal(boundWhy(b, "14:00"), null, lang)
  }
  // A stay has no time; a request with no clock time isn't made exact.
  const stay = { ...booking(), kind: "stay" } as PlanBooking
  exactTime(stay, R.es.exact)
  assert.equal(stay.atExact, undefined)
})

test("50: through the runner — the 14:00 slot for a named 15:00 is refused, the person asked (four scripts)", async () => {
  for (const [lang, r] of Object.entries(R)) {
    const st = newState("x", r.exact, lang, "https://salon.example/p")
    const b = booking()
    exactTime(b, r.exact)
    st.plan = { steps: [], questions: [], perms: [], self: [], prices: [], approved: true, booking: b } as never
    const map = { url: "https://salon.example/p", title: "", lang, more: 0, part: 1, parts: 1, forms: [], text: "", items: [{ id: "1", role: "button", label: "mar 08", state: ["pressed"] }, { id: "2", role: "button", label: "14:00" }] as MapItem[] } as PageMap
    const calls = [{ tool: "click", id: "2", date: "2026-12-08", time: "14:00" }, { tool: "ask_user", question: "15:00 isn't free; 14:00?" }]
    const io = {
      map: async () => map, act: async () => ({ ok: true, note: "the page changed" }), waitPage: async () => {},
      ask: async () => ({ ok: true, call: { why: "", ...(calls.shift() ?? { tool: "done", summary: "x" }) } as unknown as ToolCall, verdict: { cls: "free", reason: "click" } }),
      save: async () => {}, entries: async () => [], policy: { amazon: true }, maxSteps: 6, planning: false,
      device: async () => ({ reminders: "yes", calendar: "none" }), rules: async () => DEFAULT_RULES, playbook: { get: async () => null, put: async () => {} }
    } as unknown as RunnerIO
    const done = await drive(st, io)
    assert.ok(done.log.some((l) => /^refused: 14:00 isn't the time the request names/.test(l.result ?? "")), `${lang}: ${done.log.map((l) => l.result).join(" | ")}`)
    assert.equal(done.status, "asked", lang)
  }
})

test("50 (d): «first free», «earliest», «from <day>» make the days a window from the named start; a named day is exact (four scripts)", async () => {
  const { firstFree } = await import("../src/shared/agent/runner.ts")
  const stay = () => ({ kind: "stay", date: "2026-12-04", dateEnd: "2026-12-06", window: "none" }) as PlanBooking
  for (const r of ["2026年12月4日以降の最初の空いている日程で大人2名、2泊を予約して。", "Reserva 2 noches para 2 adultos en las primeras fechas libres desde el 4 de diciembre de 2026.", "Buche 2 Nächte für 2 Erwachsene ab dem 4. Dezember 2026.", "Забронируй 2 ночи на первые свободные даты с 4 декабря 2026.", "Book 2 nights at the earliest from 4 December.", "가장 빠른 날짜로 12월 4일부터 2박 예약해 줘"]) {
    const b = stay()
    firstFree(b, r)
    assert.deepEqual([b.window, b.dateEnd], ["first_free", undefined], r)
  }
  // A named day or a named stay, with none of those words: exact.
  for (const r of ["Book 2 nights from 4 to 6 December 2026.", "Забронируй 2 ночи с 4 по 6 декабря 2026.", "2026年12月4日から6日まで2泊予約して。", "2026년 12월 4일부터 6일까지 2박 예약해 줘."]) {
    const b = stay()
    firstFree(b, r)
    assert.deepEqual([b.window, b.dateEnd], ["none", "2026-12-06"], r)
  }
  for (const r of ["Запиши на стрижку с бородой в пятницу, 4 декабря, в 18:30.", "Book a table for 2 on Friday 4 December at 19:00.", "Prenota una piega martedì 8 dicembre alle 15:00"]) {
    const b = { ...booking(), date: "2026-12-04", window: "none" } as PlanBooking
    firstFree(b, r)
    assert.equal(b.window, "none", r)
  }
})
