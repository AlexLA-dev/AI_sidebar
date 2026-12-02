// Round 148, the director's decision 36 (d, e): every press the device makes itself is in the task's log with its label, in
// the same step's line; after the device's own presses the chosen service is read again — a change is said. Four scripts.
import assert from "node:assert/strict"
import { test } from "node:test"

import { DEFAULT_RULES } from "../src/shared/agent/rules.ts"
import { drive, newState, type AgentState, type RunnerIO } from "../src/shared/agent/runner.ts"
import type { MapItem, PageMap, ToolCall } from "../src/shared/agent/types.ts"

const W = {
  en: { day: "Friday 4 December", choose: "OK", rows: ["Full colour · 90 min · €60", "Men's haircut · 30 min · €25"], asked: "Men's haircut" },
  ru: { day: "Пятница, 4 декабря", choose: "Выбрать", rows: ["Полное окрашивание · 90 мин · 60 €", "Мужская стрижка · 30 мин · 25 €"], asked: "Мужская стрижка" },
  ja: { day: "12月4日(金)", choose: "決定", rows: ["フルカラー · 90分 · 60 €", "メンズカット · 30分 · 25 €"], asked: "メンズカット" },
  ar: { day: "الجمعة 4 ديسمبر", choose: "تم", rows: ["صبغ كامل · 90 دقيقة · 60 €", "قص شعر رجالي · 30 دقيقة · 25 €"], asked: "قص شعر رجالي" }
} as const
type Lang = keyof typeof W

function salon(lang: Lang, chosenShown = false) {
  const w = W[lang]
  const s = { service: "", day: "", acts: [] as ToolCall[] }
  const map = (): PageMap => ({ url: "https://salon.example/venue", title: "Salon", lang, more: 0, part: 1, parts: 1, forms: [], text: w.rows.join("\n"),
    items: [
      ...w.rows.map((r, i) => ({ id: `c${i}`, role: "button", label: w.choose, ...(chosenShown && s.service === r ? { state: ["pressed"] } : {}) }) as MapItem),
      { id: "d4", role: "button", label: w.day, ...(s.day ? { state: ["pressed"] } : {}) } as MapItem,
      ...(s.day ? ["17:30", "18:30"].map((t) => ({ id: `t${t}`, role: "button", label: t }) as MapItem) : [])
    ] } as unknown as PageMap)
  const io = {
    map: async () => map(), waitPage: async () => {},
    act: async (c: ToolCall) => {
      s.acts.push(c)
      if (c.tool === "rowtext") return { ok: true, note: "row", data: /^c\d$/.test(c.id ?? "") ? `${w.rows[Number(c.id!.slice(1))]} ${w.choose}` : "" }
      if (c.tool === "rows") return { ok: true, note: "rows", data: JSON.stringify({ rows: [{ id: "c1", text: `${w.rows[1]} ${w.choose}`, label: w.choose }], groups: [], service: 2 }) }
      if (c.tool === "click" && /^c\d$/.test(c.id ?? "")) s.service = w.rows[Number(c.id!.slice(1))]
      if (c.tool === "click" && c.id === "d4") s.day = "2026-12-04"
      return { ok: true, note: "the page changed", changed: true }
    },
    ask: async () => replies.shift() ?? { ok: true, call: { tool: "done", summary: "x", why: "" }, verdict: { cls: "free", reason: "read" } },
    save: async () => {}, entries: async () => [], policy: { amazon: true }, maxSteps: 6, planning: false,
    device: async () => ({ reminders: "yes", calendar: "none" }), rules: async () => DEFAULT_RULES, playbook: { get: async () => null, put: async () => {} }
  } as unknown as RunnerIO
  const replies: unknown[] = []
  return { io, s, replies }
}
const planned = (lang: Lang): AgentState => {
  const st = newState("dp", `Book a ${W[lang].asked} on 4 December at 18:30.`, lang, "https://salon.example/venue")
  st.plan = { steps: [], questions: [], perms: [], self: [], prices: [], approved: true, booking: { kind: "appointment", date: "2026-12-04", personal: false, from: "18:00", until: "19:00", minutes: 45, serviceNamed: W[lang].asked, match: [] } } as never
  return st
}
const reply = (call: Record<string, unknown>) => ({ ok: true, call: { why: "", ...call } as unknown as ToolCall, verdict: { cls: "free", reason: "click" } })

test("36d/e: the device's day press is in the record (the line says the result alone on success); no list's choice is pressed (four scripts)", async () => {
  for (const lang of Object.keys(W) as Lang[]) {
    const t = salon(lang)
    t.replies.push(reply({ tool: "click", id: "c1" }), reply({ tool: "set_dates", date: "2026-12-04" }))
    const st = await drive(planned(lang), t.io)
    const line = st.log.find((l) => l.call.tool === "set_dates")?.result ?? ""
    // (The director after round 148: on success the model's line says the result alone; the record keeps the press.)
    assert.ok(!line.includes("the device pressed"), `${lang}: ${line}`)
    assert.ok((st.deviceRecord ?? []).includes(W[lang].day), `${lang}: ${JSON.stringify(st.deviceRecord)}`)
    assert.equal(t.s.service, W[lang].rows[1], `${lang}: the chosen service stays the asked one`)
    assert.ok(!t.s.acts.some((a) => a.tool === "click" && a.id === "c0"), `${lang}: ${t.s.acts.map((a) => `${a.tool}#${a.id}`).join(" ")}`)
  }
})

test("36e: after the device's presses the page shows another service row chosen — said, and the service is to be chosen again (four scripts)", async () => {
  for (const lang of Object.keys(W) as Lang[]) {
    const t = salon(lang, true)
    // (The page's own change, as if a device press had moved it: the other row shown chosen after the day.)
    const act = t.io.act
    ;(t.io as any).act = async (c: ToolCall) => {
      const r = await act(c)
      if (c.tool === "click" && c.id === "d4") t.s.service = W[lang].rows[0]
      return r
    }
    t.replies.push(reply({ tool: "click", id: "c1" }), reply({ tool: "set_dates", date: "2026-12-04" }))
    const st = await drive(planned(lang), t.io)
    const line = st.log.find((l) => l.call.tool === "set_dates")?.result ?? ""
    assert.ok(line.includes("choose the plan's service again"), `${lang}: ${line}`)
    assert.equal(st.servicePressed, undefined, lang)
  }
})
