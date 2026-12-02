// Round 146, the director's decision 28: a venue is chosen for the service asked. On a list of venues when the plan names
// a service: (a) no line names it and the list has its own search or filter — the service's name goes there first;
// (b) a venue whose line names the service goes before one whose line doesn't; (c) a venue entered whose services have
// no match is left after one service_other question at most — the device's line names the list's other venues whose
// lines match. Once a page each; never a loop.
import assert from "node:assert/strict"
import { test } from "node:test"

import { answer, drive, newState, venueForService, type ActReply, type AgentState, type RunnerIO } from "../src/shared/agent/runner.ts"
import type { TaskPlan } from "../src/shared/agent/taskplan.ts"
import type { MapItem, PageMap, ToolCall } from "../src/shared/agent/types.ts"

// Five venues, two of them without the service on their line (en and ru).
const LINES: Record<string, string[]> = {
  en: ["Nova Salon 4.8 (210 reviews) · Colour · Nails", "Joe's Barbers 4.7 (180 reviews) · Men's haircut · Beard trim", "Studio K 4.9 (95 reviews) · Women's cut · Colour", "Cut & Go 4.6 (320 reviews) · Men's haircut · Kids", "Blue Spa 4.8 (60 reviews) · Massage"],
  ru: ["Салон Нова 4.8 (210 отзывов) · Окрашивание · Ногти", "Барбершоп Джо 4.7 (180 отзывов) · Мужская стрижка · Борода", "Студия К 4.9 (95 отзывов) · Женская стрижка", "Стрижка-Экспресс 4.6 (320 отзывов) · Мужская стрижка · Детская", "Спа Блю 4.8 (60 отзывов) · Массаж"]
}
const SERVICE: Record<string, string> = { en: "Men's haircut", ru: "Мужская стрижка" }
const list = (lang: string, lines = LINES[lang], box = false): PageMap => ({ url: "https://salons.example/search?q=paris", title: "Salons", lang, more: 0, part: 1, parts: 1, forms: [], text: "Salons in Paris",
  items: [...lines.map((label, n) => ({ id: `v${n}`, role: "link", label, href: `/salon/${n}` })), ...(box ? [{ id: "q", role: "textbox", label: "Search treatments", type: "search" }] : [])] as MapItem[] }) as PageMap
const planned = (lang: string): AgentState => {
  const s = newState("t28", `Book a ${SERVICE[lang]} in Paris on 4 December`, lang, "https://salons.example/search?q=paris")
  s.plan = { steps: [], questions: [], perms: [], self: [], prices: [], approved: true, booking: { kind: "appointment", date: "2026-12-04", personal: true, from: "09:00", until: "21:00", minutes: 45, serviceNamed: SERVICE[lang], match: [] } } as unknown as TaskPlan
  return s
}
const item = (m: PageMap, id: string) => m.items.find((i) => i.id === id)!

test("28b: a venue whose line doesn't name the service is sent back once, with the ones that do (two scripts)", () => {
  for (const lang of ["en", "ru"]) {
    const s = planned(lang)
    const m = list(lang)
    const why = venueForService(s, m, item(m, "v0")) ?? ""
    assert.match(why, lang === "en" ? /«Nova Salon»'s line on this list doesn't name «Men's haircut»; these do: «Joe's Barbers», «Cut & Go»/ : /doesn't name «Мужская стрижка»; these do: «Барбершоп Джо», «Стрижка-Экспресс»/, `${lang}: ${why}`)
    assert.equal(venueForService(s, m, item(m, "v0")), null, `${lang}: once a page`)
    assert.equal(venueForService(planned(lang), m, item(m, "v1")), null, `${lang}: a fitting one opens`)
  }
})

test("28a: no line names the service and the list has its own search — the service's name goes there first", () => {
  const s = planned("en")
  const m = list("en", LINES.en.map((l) => l.replace(/ · .*$/, "")), true)
  assert.match(venueForService(s, m, item(m, "v0")) ?? "", /no place's line on this list names «Men's haircut»: type «Men's haircut» into the list's own search or filter #q "Search treatments" first/)
  assert.equal(venueForService(planned("en"), list("en", LINES.en.map((l) => l.replace(/ · .*$/, ""))), item(m, "v0")), null, "no lines, no search: the model's own choice")
})

test("28: no service in the plan, or not a list of venues — nothing", () => {
  const s = planned("en")
  s.plan!.booking!.serviceNamed = ""
  assert.equal(venueForService(s, list("en"), item(list("en"), "v0")), null)
  const two = list("en", LINES.en.slice(0, 2))
  assert.equal(venueForService(planned("en"), two, item(two, "v0")), null)
})

test("28 in a run: sent back once, then the fitting venue opens; on a venue without the service, the line names the others", async () => {
  let page: PageMap = list("en")
  const acted: ToolCall[] = []
  const VENUE: PageMap = { url: "https://salons.example/salon/0", title: "Nova Salon", lang: "en", more: 0, part: 1, parts: 1, forms: [], text: "Nova Salon\nColour 90 min €45\nNails 45 min €25\nBlow-dry 30 min €20", items: [{ id: "r1", role: "button", label: "Choose" }] as MapItem[] } as PageMap
  const replies: ActReply[] = [
    { ok: true, call: { tool: "click", id: "v0", why: "" }, verdict: { cls: "free", reason: "click" }, target: 'link "Nova Salon"' },
    { ok: true, call: { tool: "click", id: "v1", why: "" }, verdict: { cls: "free", reason: "click" }, target: "link \"Joe's Barbers\"" }
  ]
  const io = {
    map: async () => page, waitPage: async () => {},
    act: async (c: ToolCall) => { acted.push(c); if (c.tool === "click" && c.id === "v1") page = VENUE; return c.tool === "rows" ? { ok: true, note: "rows", data: JSON.stringify({ rows: [], groups: [], near: [{ id: "r1", text: "Blow-dry · 30 min · €20", label: "Choose" }], service: 3 }) } : { ok: true, note: "the page went on", navigated: true } },
    ask: async () => replies.shift() ?? { ok: true, call: { tool: "done", summary: "x" }, verdict: { cls: "free", reason: "read" } },
    save: async () => {}, entries: async () => [], policy: { amazon: true }, maxSteps: 5
  } as unknown as RunnerIO
  const st = await drive(planned("en"), io)
  assert.ok(st.log.some((l) => /^refused: «Nova Salon»'s line on this list doesn't name/.test(l.result ?? "")), st.log.map((l) => l.result).join(" | "))
  assert.deepEqual(acted.filter((c) => c.tool === "click").map((c) => c.id), ["v1"], "the fitting venue opened; Nova never")
  assert.deepEqual(st.serviceVenues, ["Joe's Barbers", "Cut & Go"])
  assert.equal(st.ruleCounts?.service_venue, 1)
})

test("28c: the person said no to another service — the line names the list's venues whose lines match", async () => {
  const s = planned("en")
  s.serviceVenues = ["Joe's Barbers", "Cut & Go"]
  s.status = "confirm"
  s.pending = { call: { tool: "click", id: "r1", why: "" }, verdict: { cls: "confirm", reason: "service_other" }, target: 'button "Choose"', serviceOther: { asked: "Men's haircut", row: "Blow-dry · 30 min · €20" } }
  const io = { map: async () => list("en"), waitPage: async () => {}, act: async () => ({ ok: true, note: "x" }), ask: async () => ({ ok: true, call: { tool: "done", summary: "x" }, verdict: { cls: "free", reason: "read" } }), save: async () => {}, entries: async () => [], policy: { amazon: true }, maxSteps: 3 } as unknown as RunnerIO
  const st = await answer(s, io, "no")
  assert.ok(st.log.some((l) => /leave this place — the list's places whose lines name it: «Joe's Barbers», «Cut & Go»/.test(l.result ?? "")), st.log.map((l) => l.result).join(" | "))
})

test("28: a place the person chose or the request named is never sent back", () => {
  const s = planned("en")
  s.plan!.booking!.venue = "Nova Salon"
  const m = list("en")
  assert.equal(venueForService(s, m, item(m, "v0")), null)
})
