// Round 151's head, decision 45 (round 150's W, the specific set on a salon site: the plan's day 8 Dec, «mar 08 2026-12-08»
// read as March, the model took 9 Dec 15:00 and the booking's card came for the 9th — `bookingDays` took the day the model
// picked): on a request that names its day, a time chosen for another day and the booking's press go only for that day, or
// a day the person gave in an answer; and «mar» — the one short form that is a weekday (fr, es, it) and a month (en, es, it,
// pt, tr) — beside a day number is Tuesday on a page that names another month. Four scripts.
import assert from "node:assert/strict"
import { test } from "node:test"

import { dayItems, dayOfOnPage } from "../src/shared/agent/dates.ts"
import { bookingDays, namedDay, namedDayTime } from "../src/shared/agent/runner.ts"
import type { MapItem, PageMap, ToolCall } from "../src/shared/agent/types.ts"

const plan = (window?: string, dayLast?: string) => ({ approved: true, booking: { kind: "appointment", date: "2026-12-08", from: "14:00", until: "16:00", at: "15:00", ...(window ? { window } : {}), ...(dayLast ? { dayLast } : {}) } })
const state = (extra: Record<string, unknown> = {}) => ({ request: "x", replies: [], plan: plan(), ...extra }) as any
const page = (items: Partial<MapItem>[], text = "") => ({ url: "https://salon.example/p", title: "", lang: "", forms: [], more: 0, part: 1, parts: 1, text, items: items.map((i, n) => ({ id: String(n), role: "button", label: "", ...i })) }) as unknown as PageMap

test("45: a named day — a time chosen for another day is refused; a day the person gave, or a window, isn't (four scripts)", () => {
  const slot = { id: "s", role: "option", label: "15:00" } as MapItem
  for (const [lang, reply] of [["it", "Prenota mercoledì 2026-12-09"], ["es", "Reserva el 9 de diciembre"], ["fr", "Réserve le 9 décembre"], ["en", "Book 9 December"]]) {
    const call = { tool: "select", id: "s", option: "15:00", date: "2026-12-09", time: "15:00" } as ToolCall
    assert.match(namedDayTime(state(), slot, call) ?? "", /names its day, Tue, 8 Dec 2026: a time on Wed, 9 Dec 2026 isn't for it/, lang)
    assert.equal(namedDayTime(state({ replies: [reply] }), slot, call), null, `${lang}: the person's own day`)
    assert.equal(namedDayTime(state(), slot, { ...call, date: "2026-12-08" }), null, `${lang}: the asked day`)
  }
  assert.equal(namedDay(state({ plan: plan("this_week", "2026-12-13") })), false)
  assert.equal(namedDayTime(state({ plan: plan("this_week", "2026-12-13") }), slot, { tool: "select", id: "s", date: "2026-12-09", time: "15:00" } as ToolCall), null, "a window")
})

test("45: bookingDays never takes the day the model picked on a named-day request; it does in a window", () => {
  const map = page([{ label: "Wed 9 Dec", state: ["selected"] }])
  assert.equal(bookingDays(state({ picked: { date: "2026-12-09" } }), map), null)
  const win = state({ plan: plan("this_week", "2026-12-13"), picked: { date: "2026-12-09" } })
  assert.deepEqual(bookingDays(win, map), { date: "2026-12-09" })
})

test("45, the parse: «mar» beside a day number is Tuesday on a page naming another month (four scripts' strips)", () => {
  const strips: Array<[string, string, string]> = [["it", "dicembre 2026", "mar 08"], ["es", "diciembre de 2026", "mar 8"], ["fr", "décembre 2026", "mar. 8"], ["it", "dicembre 2026", "mar 08 2026-12-08"]]
  for (const [lang, head, label] of strips) {
    const map = page([{ label: "lun 07" }, { label }, { label: "mer 09" }], head)
    assert.deepEqual(dayItems(map, "2026-12-08").map((i) => i.label), [label], `${lang} ${label}`)
    assert.equal(dayOfOnPage(map, label, "2026-12-08"), "2026-12-08", `${lang} ${label}`)
  }
  // March itself, or a page that names March: «Mar 8» stays March.
  const march = page([{ label: "Mar 8" }], "March 2027")
  assert.equal(dayOfOnPage(march, "Mar 8", "2027-03-01"), "2027-03-08")
  assert.deepEqual(dayItems(page([{ label: "Mar 8" }], "December 2026"), "2026-12-08").length, 1, "Tuesday 8 Dec on a December page")
  assert.deepEqual(dayItems(page([{ label: "Mar 9" }], "December 2026"), "2026-12-09").length, 0, "9 Dec isn't a Tuesday")
})

test("45 amended: a booking form whose own line names the asked day, with no date control, holds it; evidence against refuses (four scripts)", async () => {
  const { textHoldsDay } = await import("../src/shared/agent/runner.ts")
  const lines: Array<[string, string, string]> = [
    ["en", "Table for 2 · Tue 8 Dec 2026 · 15:00", "Table for 2 · Wed 9 Dec 2026 · 15:00"],
    ["de", "Tisch für 2 · Di., 8. Dez. 2026 · 15:00", "Tisch für 2 · Mi., 9. Dez. 2026 · 15:00"],
    ["ja", "2名様 · 2026年12月8日(火) · 15:00", "2名様 · 2026年12月9日(水) · 15:00"],
    ["ru", "Стол на 2 · вт, 8 дек. 2026 · 15:00", "Стол на 2 · ср, 9 дек. 2026 · 15:00"]
  ]
  for (const [lang, good, other] of lines) {
    const form = (line: string, extra: Partial<MapItem>[] = []) => ({ ...page([{ label: "Confirm booking" }, { role: "textbox", label: "Name", lock: "personal" }, ...extra]), outline: `${line} [#1 button "Book"]` }) as PageMap
    assert.equal(textHoldsDay(form(good), "2026-12-08"), true, `${lang} the line names the day`)
    assert.deepEqual(bookingDays(state(), form(good)), { date: "2026-12-08" }, `${lang} bookingDays`)
    assert.equal(textHoldsDay(form(other), "2026-12-08"), false, `${lang} another day named`)
    assert.equal(textHoldsDay(form(`${good} · ${other}`), "2026-12-08"), false, `${lang} two days named`)
    // A date control on the page decides: unset, or set to another day, holds nothing.
    assert.equal(textHoldsDay(form(good, [{ role: "textbox", type: "date", label: "Date", value: "2026-12-09" }]), "2026-12-08"), false, `${lang} a date control`)
    assert.equal(bookingDays(state(), form("")), null, `${lang} no evidence at all`)
  }
})

// 45 amended, round 151's gate (r151g: a stay list's «Reserve» after set_dates landed 4–6 Dec and the dialog's Apply, and
// a salon's plain strip after the model's own press on «Пт 4 дек», both refused with nothing on the page against the day):
// the booking's press is refused only on evidence against — another day set or named, a date field unset or set to another
// day; the device's set or the task's own press on the asked day, with nothing against it, stands. Four scripts.
test("45 amended: nothing against the asked day and the task's own set or press on it — the press goes (four scripts)", async () => {
  const { dayAgainst, dayFor } = await import("../src/shared/agent/runner.ts")
  const stayPlan = { approved: true, booking: { kind: "stay", date: "2026-12-04", dateEnd: "2026-12-06" } }
  const lists: Array<[string, string, string, string]> = [
    ["en", "Check-in", "L7 Hongdae · 4–6 · €104", "Reserve"],
    ["ko", "체크인", "L7 홍대 · 4–6 · €104", "예약하기"],
    ["ja", "チェックイン", "L7 弘大 · 4–6 · €104", "予約する"],
    ["ru", "Заезд", "L7 Хондэ · 4–6 · €104", "Забронировать"]
  ]
  for (const [lang, open, row, reserve] of lists) {
    const map = page([{ label: open }, { label: reserve }], row)
    const st = state({ plan: stayPlan, stay: { in: "2026-12-04", out: "2026-12-06" } })
    assert.equal(dayAgainst(st, map), false, `${lang} a picker's opener holds nothing against`)
    assert.equal(dayFor(st), true, `${lang} the device's set`)
    assert.equal(dayFor(state({ plan: stayPlan, stay: { in: "2026-12-04", out: "2026-12-06" }, daysOff: true })), false, `${lang} the model's own other day since`)
    assert.equal(dayFor(state({ plan: stayPlan, stay: { in: "2026-12-05", out: "2026-12-07" } })), false, `${lang} other nights`)
    assert.equal(dayFor(state({ plan: stayPlan })), false, `${lang} no evidence`)
  }
  const strips: Array<[string, string, string]> = [["ru", "Пт 4 дек", "Сб 5 дек"], ["en", "Fri 4 Dec", "Sat 5 Dec"], ["ja", "12月4日(金)", "12月5日(土)"], ["ar", "الجمعة 4 ديسمبر", "السبت 5 ديسمبر"]]
  const salon = { approved: true, booking: { kind: "appointment", date: "2026-12-04", from: "18:30", until: "18:30", at: "18:30" } }
  for (const [lang, fri, sat] of strips) {
    const map = page([{ label: fri }, { label: sat }, { label: "18:30" }])
    assert.equal(dayAgainst(state({ plan: salon, picked: { date: "2026-12-04" } }), map), false, `${lang} an unmarked strip`)
    assert.equal(dayFor(state({ plan: salon, picked: { date: "2026-12-04" } })), true, `${lang} the task's own press on the day`)
    assert.equal(dayFor(state({ plan: salon, picked: { date: "2026-12-05" } })), false, `${lang} a press on another day`)
    // Evidence against: another day marked, a date field empty or set to another day.
    assert.equal(dayAgainst(state({ plan: salon }), page([{ label: fri }, { label: sat, state: ["pressed"] }])), true, `${lang} another day marked`)
    assert.equal(dayAgainst(state({ plan: salon }), page([{ role: "textbox", type: "date", label: "Date", value: "" }])), true, `${lang} a date field unset`)
    assert.equal(dayAgainst(state({ plan: salon }), page([{ role: "textbox", type: "date", label: "Date", value: "2026-12-05" }])), true, `${lang} a date field on another day`)
    assert.equal(dayAgainst(state({ plan: salon }), page([{ role: "textbox", type: "date", label: "Date", value: "2026-12-04" }])), false, `${lang} a date field on the day`)
  }
})
