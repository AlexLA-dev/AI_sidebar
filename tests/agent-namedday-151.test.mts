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
