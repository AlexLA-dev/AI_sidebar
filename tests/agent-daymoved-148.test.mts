// The director's decisions 25d and 25e (after reading b7d7ee97): the day that stands by the device's own press on a page
// that marks no day chosen. (25d) A press of the model's that isn't a time slot — a pager arrow, «next», a tab — after
// which the page shows times or days it didn't show before ends it; a slot press, a staff choice keeping the times and a
// «Continue» to the details page don't. (25e) On a page with the person's fields, its text naming days without the
// booking's day outranks the press («not confirmed», naming the page's day); naming the asked day or no day: passes.
import assert from "node:assert/strict"
import { test } from "node:test"

import { answer, drive, newState, type ActReply, type AgentState, type RunnerIO } from "../src/shared/agent/runner.ts"
import type { TaskPlan } from "../src/shared/agent/taskplan.ts"
import type { MapItem, PageMap, ToolCall } from "../src/shared/agent/types.ts"

const LANGS = {
  en: { day: (d: number) => `${d} December 2026`, next: "Next day ›", staff: "Any staff", go: "Continue", book: "Book", name: "Name", typed: "Anna Petrova", on: (d: number) => `Your booking: ${d} December 2026, 18:30` },
  ru: { day: (d: number) => `${d} декабря 2026`, next: "Следующий день ›", staff: "Любой мастер", go: "Продолжить", book: "Записаться", name: "Имя", typed: "Anna Petrova", on: (d: number) => `Ваша запись: ${d} декабря 2026, 18:30` },
  ja: { day: (d: number) => `2026年12月${d}日`, next: "翌日 ›", staff: "指名なし", go: "次へ", book: "予約する", name: "名前", typed: "Anna Petrova", on: (d: number) => `ご予約: 2026年12月${d}日 18:30` },
  ar: { day: (d: number) => `${d} ديسمبر 2026`, next: "اليوم التالي ›", staff: "أي موظف", go: "متابعة", book: "احجز", name: "الاسم", typed: "Anna Petrova", on: (d: number) => `حجزك: ${d} ديسمبر 2026، 18:30` }
} as const
type Lang = keyof typeof LANGS
const TIMES: Record<number, string[]> = { 1: [], 2: ["18:30", "19:30"], 3: ["17:00", "20:00"], 4: ["18:00"], 5: ["18:00"], 6: ["18:00"], 7: ["18:00"] }
const FULL = { en: "Fully booked", ru: "Нет мест", ja: "満席", ar: "محجوز بالكامل" } as const

/** A strip that marks no day chosen; the chosen day's times; a pager that moves the day; a staff choice; «Continue» to the
 *  details (name, «Book»), whose summary names `summaryDay` (0: none). */
function salon(lang: Lang, summaryDay: (st: { day: number }) => number = (st) => st.day) {
  const w = LANGS[lang]
  const s = { day: 0, time: "", details: false, name: "", booked: "", acted: [] as ToolCall[] }
  const page = (): PageMap => {
    const items: Partial<MapItem>[] = s.details
      ? [{ id: "nm", role: "textbox", label: w.name, form: 0, lock: "personal", ...(s.name ? { value: s.name } : {}) }, { id: "bk", role: "button", label: w.book, type: "submit", form: 0 }]
      : [
          ...[1, 2, 3, 4, 5, 6, 7].map((d) => ({ id: `d${d}`, role: "button", label: w.day(d) })),
          ...(s.day ? [{ id: "nx", role: "button", label: w.next }, { id: "sf", role: "button", label: w.staff }] : []),
          ...(TIMES[s.day] ?? []).map((t) => ({ id: `t${t}`, role: "button", label: t, ...(s.time === t ? { state: ["pressed"] } : {}) })),
          ...(s.time ? [{ id: "cn", role: "button", label: w.go }] : [])
        ] as Partial<MapItem>[]
    const sd = s.details ? summaryDay(s) : 0
    return { url: "https://salon.example/book", title: "Book", lang, more: 0, part: 1, parts: 1, forms: s.details ? [{ n: 0, fillable: true }] : [], text: `${!s.details && s.day === 1 ? FULL[lang] : ""}${s.details && sd ? w.on(sd) : ""}${s.booked ? `\nBooked: ${s.booked}` : ""}`,
      items: items.map((i) => ({ role: "button", label: "", ...i })) as MapItem[] } as PageMap
  }
  const io = (replies: ActReply[]): RunnerIO => ({
    map: async () => page(), waitPage: async () => {}, settleMs: 0,
    act: async (c: ToolCall) => {
      s.acted.push(c)
      if (c.tool === "click" && /^d\d$/.test(c.id ?? "")) { s.day = Number(c.id!.slice(1)); s.time = "" }
      if (c.tool === "click" && c.id === "nx") { s.day = Math.min(7, s.day + 1); s.time = "" }
      if (c.tool === "click" && c.id?.startsWith("t")) s.time = c.id.slice(1)
      if (c.tool === "click" && c.id === "cn") s.details = true
      if (c.tool === "type" && c.id === "nm") s.name = c.text ?? ""
      if (c.tool === "click" && c.id === "bk" && s.name) s.booked = `2026-12-0${s.day} ${s.time}`
      return { ok: true, note: "the page changed", changed: true }
    },
    ask: async () => replies.shift() ?? { ok: true, call: { tool: "done", summary: "ok" }, verdict: { cls: "free", reason: "read" } },
    save: async () => {}, entries: async () => [], policy: { amazon: true }, maxSteps: 14
  } as unknown as RunnerIO)
  return { s, io }
}
const planned = (lang: Lang): AgentState => {
  const st = newState("dm", "Book a cut at the first free evening time between 1 and 7 December. Name Anna Petrova.", lang, "https://salon.example/book")
  st.plan = { steps: [], questions: [], perms: [], self: [], prices: [], approved: true, booking: { kind: "appointment", date: "2026-12-01", dayLast: "2026-12-07", personal: true, from: "17:00", until: "21:00", minutes: 30 } } as unknown as TaskPlan
  return st
}
const reply = (call: ToolCall, cls = "free", reason = "x"): ActReply => ({ ok: true, call, verdict: { cls, reason }, target: null } as unknown as ActReply)
const tail = (lang: Lang): ActReply[] => [
  reply({ tool: "click", id: "cn", why: "" }),
  reply({ tool: "type", id: "nm", text: LANGS[lang].typed, why: "" }, "personal"),
  reply({ tool: "click", id: "bk", why: "" }, "confirm", "submit")
]
async function run(lang: Lang, replies: ActReply[], summary?: (st: { day: number }) => number) {
  const g = salon(lang, summary)
  const io = g.io(replies)
  let st = await drive(planned(lang), io)
  for (let k = 0; k < 3 && st.status === "confirm"; k++) st = await answer(st, io, "yes")
  return { g, st, all: st.log.map((l) => `${l.call.tool}${l.call.id ? ` ${l.call.id}` : ""} → ${l.result}`).join(" | ") }
}

test("25d: a pager moves the day after the device's own day press — the booking's press refused, nothing booked (four scripts)", async () => {
  for (const lang of Object.keys(LANGS) as Lang[]) {
    // (The details page names no day: only the press stood for it.)
    const { g, st, all } = await run(lang, [reply({ tool: "set_dates", date: "2026-12-01", why: "" }), reply({ tool: "click", id: "nx", why: "" }), reply({ tool: "click", id: "t17:00", date: "2026-12-02", time: "17:00", why: "" }), ...tail(lang)], () => 0)
    assert.equal(g.s.booked, "", `${lang}: ${all}`)
    assert.ok(st.log.some((l) => /isn't confirmed any more/.test(l.result ?? "")), `${lang}: the press's line says so — ${all}`)
    assert.equal(st.dayByPress, undefined, lang)
  }
})

test("25d: a slot press, a staff choice keeping the times and «Continue» to the details keep the day — 2 Dec booked (four scripts)", async () => {
  for (const lang of Object.keys(LANGS) as Lang[]) {
    const { g, all } = await run(lang, [reply({ tool: "set_dates", date: "2026-12-01", why: "" }), reply({ tool: "click", id: "sf", why: "" }), reply({ tool: "click", id: "t18:30", date: "2026-12-02", time: "18:30", why: "" }), ...tail(lang)])
    assert.equal(g.s.booked, "2026-12-02 18:30", `${lang}: ${all}`)
  }
})

test("25e: the details page's summary names another day — not confirmed, naming it; the asked day or no day — booked (four scripts)", async () => {
  const steps = (lang: Lang) => [reply({ tool: "set_dates", date: "2026-12-01", why: "" }), reply({ tool: "click", id: "t18:30", date: "2026-12-02", time: "18:30", why: "" }), ...tail(lang)]
  for (const lang of Object.keys(LANGS) as Lang[]) {
    const other = await run(lang, steps(lang), () => 3)
    assert.equal(other.g.s.booked, "", `${lang}: ${other.all}`)
    assert.ok(other.st.log.some((l) => l.call.id === "bk" && /^refused: not confirmed: this page names Thu, 3 Dec 2026, not the booking's day \(Wed, 2 Dec 2026\)/.test(l.result ?? "")), `${lang}: ${other.all}`)
    const same = await run(lang, steps(lang), (s) => s.day)
    assert.equal(same.g.s.booked, "2026-12-02 18:30", `${lang}: ${same.all}`)
    const none = await run(lang, steps(lang), () => 0)
    assert.equal(none.g.s.booked, "2026-12-02 18:30", `${lang}: by the press — ${none.all}`)
  }
})
