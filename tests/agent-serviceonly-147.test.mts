// Round 147, the director's amendment 19h (after round 146's salon runs: the booking's last press, «Pay at the venue € 25
// Complete the booking», was taken for another service's row and the person got «book no other service» one press from
// done): `service_other` is only about choosing a service — a press in the service list before the plan's service is
// chosen in this task. Never once a row is chosen, never the booking's own press, a payment or a details form's button.
import assert from "node:assert/strict"
import { test } from "node:test"

import { DEFAULT_RULES } from "../src/shared/agent/rules.ts"
import { drive, newState, type AgentState, type RunnerIO } from "../src/shared/agent/runner.ts"
import type { MapItem, PageMap, ToolCall } from "../src/shared/agent/types.ts"

// The four scripts: the asked service, another one, the checkout's last button with the venue's payment and a price.
const LANGS = {
  en: { day: "Fri, 4 December 2026 · 10:00", asked: "Men's haircut", other: "Colour", choose: "Choose", pay: "Pay at the venue € 25 Complete the booking", btn: "Complete the booking", name: "Name", phone: "Phone" },
  ru: { day: "4 декабря 2026 · 10:00", asked: "Мужская стрижка", other: "Окрашивание", choose: "Выбрать", pay: "Оплата в салоне 25 € Завершить запись", btn: "Завершить запись", name: "Имя", phone: "Телефон" },
  ja: { day: "2026年12月4日 10:00", asked: "メンズカット", other: "カラー", choose: "選択", pay: "店舗でお支払い ¥2,500 予約を確定する", btn: "予約を確定する", name: "名前", phone: "電話" },
  ar: { day: "4 ديسمبر 2026 · 10:00", asked: "قص شعر رجالي", other: "صبغ", choose: "اختيار", pay: "الدفع في الصالون 25 € إتمام الحجز", btn: "إتمام الحجز", name: "الاسم", phone: "الهاتف" }
} as const
type Lang = keyof typeof LANGS

function stand(lang: Lang, checkoutForm = true) {
  const w = LANGS[lang]
  const rows: Record<string, string> = { r0: `${w.asked} · 30 min · €25 · ${w.choose}`, r1: `${w.other} · 90 min · €45 · ${w.choose}`, b: w.pay }
  let at = "list"
  const acts: ToolCall[] = []
  const list = (): PageMap => ({ url: "https://salon.example/venue", title: "Salon", lang, more: 0, part: 1, parts: 1, forms: [], text: `${rows.r0}\n${rows.r1}\nKids 30 min €18`,
    items: [{ id: "r0", role: "button", label: w.choose }, { id: "r1", role: "button", label: w.choose }] } as unknown as PageMap)
  // (As on the salon site: the checkout opens on the venue's own page — one address — and its cart shows the prices.)
  const checkout = (): PageMap => ({ url: "https://salon.example/venue", title: "Checkout", lang, more: 0, part: 1, parts: 1, forms: checkoutForm ? [{ n: 0, fillable: true }] : [], text: `${w.day}\n${w.asked} 30 min €25\nSubtotal €25\nTotal €25\n${w.pay}`,
    items: [
      ...(checkoutForm ? [{ id: "nm", role: "textbox", label: w.name, form: 0, lock: "personal", value: "A" }, { id: "ph", role: "textbox", label: w.phone, type: "tel", form: 0, lock: "personal", value: "+44 7700 900123" }] : []),
      // (The button's own label is only its words; the row the hands read around it carries the payment and the price.)
      { id: "b", role: "button", label: w.btn, ...(checkoutForm ? { type: "submit", form: 0 } : {}) }
    ] } as unknown as PageMap)
  const x = {
    map: async () => (at === "list" ? list() : checkout()), waitPage: async () => {},
    act: async (c: ToolCall) => {
      acts.push(c)
      if (c.tool === "rows") return { ok: true, note: "rows", data: JSON.stringify({ rows: [{ id: "r0", text: rows.r0, label: w.choose }], groups: [], service: 1 }) }
      if (c.tool === "rowtext") return { ok: true, note: "row", data: rows[c.id ?? ""] ?? "" }
      if (c.tool === "click" && c.id === "r0") at = "checkout"
      return { ok: true, note: "the page went on", changed: true }
    },
    ask: async () => replies.shift() ?? { ok: true, call: { tool: "done", summary: "x", why: "" }, verdict: { cls: "free", reason: "read" } },
    save: async () => {}, entries: async () => [], policy: { amazon: true }, maxSteps: 8, planning: false,
    device: async () => ({ reminders: "yes", calendar: "none" }), rules: async () => DEFAULT_RULES, playbook: { get: async () => null, put: async () => {} }
  } as unknown as RunnerIO
  const replies: unknown[] = []
  return { x, acts, replies }
}
const planned = (lang: Lang): AgentState => {
  const st = newState("so147", `Book a ${LANGS[lang].asked} on 4 December.`, lang, "https://salon.example/venue")
  st.plan = { steps: [], questions: [], perms: [], self: [], prices: [], approved: true, booking: { kind: "appointment", date: "2026-12-04", personal: false, from: "09:00", until: "21:00", minutes: 45, serviceNamed: LANGS[lang].asked, match: [] } } as never
  return st
}
const reply = (call: Record<string, unknown>, cls = "free", reason = "click") => ({ ok: true, call: { why: "", ...call } as unknown as ToolCall, verdict: { cls, reason } })

test("19h: the checkout's last press, with a price and other words, after the matched service — the booking's card, never service_other (four scripts)", async () => {
  for (const lang of Object.keys(LANGS) as Lang[]) {
    for (const form of [true, false]) {
      const t = stand(lang, form)
      t.replies.push(reply({ tool: "click", id: "r0" }), reply({ tool: "click", id: "b" }, "confirm", form ? "submit" : "checkout_step"))
      const st = await drive(planned(lang), t.x)
      const all = st.log.map((l) => `${l.call.tool} ${l.call.id ?? ""} → ${l.result}`).join(" | ")
      assert.notEqual(st.pending?.verdict.reason, "service_other", `${lang} form=${form}: ${all}`)
      assert.ok(!st.serviceOffer, `${lang} form=${form}: no other-service offer — ${all}`)
      // (The press's own card: the booking's «Do it?», or the person's own step where the device reads it as the payment.)
      assert.ok(st.status === "confirm" || st.status === "self", `${lang} form=${form}: the press's own card — ${st.status} ${all}`)
      assert.ok(!st.log.some((l) => /instead of/.test(l.result ?? "")), `${lang} form=${form}: ${all}`)
    }
  }
})

test("19h: a row that doesn't fit, before any service is chosen — still the card, as decided (four scripts)", async () => {
  for (const lang of Object.keys(LANGS) as Lang[]) {
    const t = stand(lang)
    t.replies.push(reply({ tool: "click", id: "r1" }))
    const st = await drive(planned(lang), t.x)
    assert.equal(st.pending?.verdict.reason, "service_other", `${lang}: ${st.log.map((l) => l.result).join(" | ")}`)
    assert.equal(st.serviceOffer?.row.startsWith(LANGS[lang].other), true, lang)
  }
})

test("19h: a details page's priced button is never another service's row, even before a row was chosen", async () => {
  const t = stand("en")
  // (Straight to the checkout: no row chosen by the device — its personal fields make it a details page.)
  t.x.map = async () => ({ url: "https://salon.example/checkout", title: "Checkout", lang: "en", more: 0, part: 1, parts: 1, forms: [{ n: 0, fillable: true }], text: "Total €25\nColour 90 min €45\nBeard 20 min €15",
    items: [{ id: "nm", role: "textbox", label: "Name", form: 0, lock: "personal" }, { id: "b", role: "button", label: LANGS.en.btn, type: "submit", form: 0 }] } as unknown as PageMap)
  t.replies.push(reply({ tool: "click", id: "b" }, "confirm", "submit"))
  const st = await drive(planned("en"), t.x)
  assert.notEqual(st.pending?.verdict.reason, "service_other", st.log.map((l) => l.result).join(" | "))
})

test("19h: a place's own link on a list, whose card names the service, opens the place — no service chosen; there another row is the card", async () => {
  const t = stand("en")
  let at = "places"
  const places = (): PageMap => ({ url: "https://salon.example/barbers", title: "Barbers", lang: "en", more: 0, part: 1, parts: 1, forms: [], text: "Barbers in Paris",
    items: ["Joe's Barbers", "Cut & Go", "Studio K"].map((n, i) => ({ id: `v${i}`, role: "link", label: `${n} 4.${7 + i} (${100 + i * 20} reviews) · Men's haircut · Beard trim · from €25`, href: `/venue?id=${i}` })) } as unknown as PageMap)
  const venueMap = t.x.map
  t.x.map = async (o) => (at === "places" ? places() : venueMap(o))
  const act = t.x.act
  t.x.act = async (c: ToolCall) => { if (c.tool === "go" || (c.tool === "click" && c.id?.startsWith("v"))) { at = "venue"; return { ok: true, note: "the page went on", changed: true } }; return act(c) }
  t.replies.push(reply({ tool: "go", id: "v0" }), reply({ tool: "click", id: "r1" }))
  const st = await drive(planned("en"), t.x)
  const all = st.log.map((l) => `${l.call.tool} ${l.call.id ?? ""} → ${l.result}`).join(" | ")
  assert.doesNotMatch(all, /the service chosen now is «Joe's Barbers/, all)
  assert.equal(st.pending?.verdict.reason, "service_other", `the venue's other row is the person's card — ${all}`)
})

test("19h: a service chosen at one place, then another place opened — a row there that doesn't fit is the card again", async () => {
  const t = stand("en")
  t.replies.push(reply({ tool: "click", id: "r0" }))
  let st = await drive(planned("en"), t.x)
  assert.ok(st.servicePressed, "chosen at the first place")
  // (The person's «try another salon»: a list of places, one opened, its rows.)
  let at = "places"
  t.x.map = async () => (at === "places" ? ({ url: "https://salon.example/barbers", title: "Barbers", lang: "en", more: 0, part: 1, parts: 1, forms: [], text: "Barbers",
    items: ["A", "B", "C"].map((n, i) => ({ id: `v${i}`, role: "link", label: `${n} Barbers 4.${7 + i} (${100 + i} reviews)`, href: `/venue?id=${i}` })) } as unknown as PageMap) : ({ url: "https://salon.example/venue?id=2", title: "C Barbers", lang: "en", more: 0, part: 1, parts: 1, forms: [], text: "Men's haircut · 30 min · €25\nColour · 90 min · €45\nKids 30 min €18",
    items: [{ id: "r0", role: "button", label: "Choose" }, { id: "r1", role: "button", label: "Choose" }] } as unknown as PageMap))
  const act = t.x.act
  t.x.act = async (c: ToolCall) => { if (c.tool === "go") { at = "venue"; return { ok: true, note: "the page went on", changed: true } }; return act(c) }
  st.status = "running" as never
  t.replies.push(reply({ tool: "go", id: "v2" }), reply({ tool: "click", id: "r1" }))
  st = await drive(st, t.x)
  assert.equal(st.pending?.verdict.reason, "service_other", st.log.map((l) => `${l.call.tool} ${l.call.id ?? ""} → ${l.result}`).join(" | "))
})
