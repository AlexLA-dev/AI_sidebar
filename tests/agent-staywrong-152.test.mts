// Round 152's head, the director's decision 51 (round 151's W rows on a booking engine: set_dates set 2–4 Dec, the page
// held 4–6 Dec, the model pressed «6 dic» itself — decision 21's note — and «Confirmar», an entering press with no day
// check, carried the wrong stay to the «Do it?»): (a) after a date action every press is refused while the page holds
// another stay than the one set_dates set, the named one or one the person gave, both named; (b) a model's own press on a
// day outside that stay is refused, not noted; (c) the device puts the stay right once itself, then asks. Four scripts.
import assert from "node:assert/strict"
import { test } from "node:test"

import { dateStep, drive, newState, stayHeldWrong, type RunnerIO } from "../src/shared/agent/runner.ts"
import type { MapItem, PageMap, ToolCall } from "../src/shared/agent/types.ts"

const L = {
  es: { set: "Salamanca, 2 dic 2026 - 4 dic 2026", d: (n: number) => `${n} dic 2026`, held: "Salamanca, 4 dic 2026 - 6 dic 2026", reply: "Reserva del 4 al 6 diciembre", confirm: "Confirmar" },
  en: { set: "Salamanca, 2 Dec 2026 – 4 Dec 2026", d: (n: number) => `${n} December 2026`, held: "Salamanca, 4 Dec 2026 – 6 Dec 2026", reply: "Book 4–6 December", confirm: "Continue" },
  ru: { set: "Саламанка, 2 дек. 2026 – 4 дек. 2026", d: (n: number) => `${n} декабря 2026`, held: "Саламанка, 4 дек. 2026 – 6 дек. 2026", reply: "Бронируй с 4 по 6 декабря", confirm: "Продолжить" },
  ja: { set: "サラマンカ 2026年12月2日〜2026年12月4日", d: (n: number) => `2026年12月${n}日`, held: "サラマンカ 2026年12月4日〜2026年12月6日", reply: "12月4日から6日まで予約して", confirm: "次へ" }
} as const
type Lang = keyof typeof L
const page = (items: Partial<MapItem>[], text = "", url = "https://hotels.example/es/reservation/x/") => ({ url, title: "", lang: "", forms: [], more: 0, part: 1, parts: 1, text, items: items.map((i, n) => ({ id: String(n), role: "button", label: "", ...i })) }) as unknown as PageMap
const window = () => ({ request: "first free 2 nights", replies: [] as string[], plan: { approved: true, booking: { kind: "stay", date: "2026-12-02", window: "first_free", from: "09:00", until: "21:00" } }, staySet: { in: "2026-12-02", out: "2026-12-04" } }) as any

test("51 (b): the model's own press on a day outside the stay set_dates set is refused, hard; the set days and the person's days go (four scripts)", () => {
  for (const lang of Object.keys(L) as Lang[]) {
    const w = L[lang]
    const cal = [2, 3, 4, 5, 6, 7].map((n) => ({ id: `d${n}`, role: "button", label: w.d(n) }) as MapItem)
    const map = page(cal)
    const st = window()
    assert.match(dateStep(st, map, cal[4]) ?? "", /isn't a day of this stay.*use set_dates/, `${lang} 6 Dec`)
    assert.equal(st.hardDay, true, `${lang} hard`)
    assert.equal(dateStep(window(), map, cal[0]), null, `${lang} 2 Dec`)
    assert.equal(dateStep(window(), map, cal[2]), null, `${lang} 4 Dec`)
    const answered = { ...window(), replies: [w.reply] }
    assert.equal(dateStep(answered, map, cal[4]), null, `${lang} the person's day`)
  }
})

test("51 (a): the page holding another stay is read against the stay set; the person's stay and the set one pass (four scripts)", () => {
  for (const lang of Object.keys(L) as Lang[]) {
    const w = L[lang]
    const held = page([{ label: w.confirm }], w.held)
    const wrong = stayHeldWrong(window(), held)
    assert.deepEqual([wrong?.held.in, wrong?.held.out, wrong?.want.in, wrong?.want.out], ["2026-12-04", "2026-12-06", "2026-12-02", "2026-12-04"], lang)
    assert.equal(stayHeldWrong({ ...window(), replies: [w.reply] }, held), null, `${lang} the person's stay`)
    assert.equal(stayHeldWrong(window(), page([{ label: w.confirm }], w.set)), null, `${lang} the set stay`)
    // The address alone: checkin= / checkout=.
    assert.ok(stayHeldWrong(window(), page([{ label: w.confirm }], "", "https://hotels.example/r/?checkin=2026-12-04&checkout=2026-12-06")), `${lang} the address`)
  }
})

test("51 (a, c): an entering press on a page holding another stay — the device tries once, then the press is refused with both stays (four scripts)", async () => {
  for (const lang of Object.keys(L) as Lang[]) {
    const w = L[lang]
    const map = page([{ id: "go", label: w.confirm }], w.held)
    const calls = [{ tool: "click", id: "go", why: "" }]
    const io = {
      map: async () => map, waitPage: async () => {}, act: async () => ({ ok: true, note: "the page changed", changed: true }),
      ask: async () => { const c = calls.shift(); return c ? { ok: true, call: c, verdict: { cls: "free", reason: "entry" }, target: null } : { ok: true, call: { tool: "done", summary: "x" }, verdict: { cls: "free", reason: "read" } } },
      save: async () => {}, entries: async () => [], policy: { amazon: true }, maxSteps: 4, settleMs: 0
    } as unknown as RunnerIO
    const st = newState("w", "x", lang, map.url)
    st.plan = { steps: [], questions: [], perms: [], self: [], prices: [], approved: true, booking: { kind: "stay", date: "2026-12-02", window: "first_free", from: "09:00", until: "21:00", personal: false, minutes: 0 } } as never
    st.staySet = { in: "2026-12-02", out: "2026-12-04" }
    st.sawDate = true
    const done = await drive(st, io)
    const refusal = done.log.map((l) => l.result ?? "").find((r) => /^refused: the page holds/.test(r)) ?? ""
    assert.match(refusal, /holds Fri, 4 Dec 2026 to Sun, 6 Dec 2026, not Wed, 2 Dec 2026 to Fri, 4 Dec 2026/, `${lang}: ${done.log.map((l) => l.result).join(" | ")}`)
    assert.match(refusal, /set .* again itself once/, `${lang} the device tried once: ${refusal}`)
  }
})

test("51 (c): the device puts the stay right itself once — the press goes after it (four scripts)", async () => {
  for (const lang of Object.keys(L) as Lang[]) {
    const w = L[lang]
    const s = { picked: [4, 6] as number[], acted: [] as string[] }
    const map = (): PageMap => page([...[2, 3, 4, 5, 6, 7].map((n) => ({ id: `d${n}`, label: w.d(n), ...(s.picked.includes(n) ? { state: ["selected"] } : {}) })), { id: "go", label: w.confirm }], `${w.d(s.picked[0])} – ${w.d(s.picked[1] ?? s.picked[0])}`)
    const calls = [{ tool: "click", id: "go", why: "" }, { tool: "click", id: "go", why: "" }]
    const io = {
      map: async () => map(), waitPage: async () => {},
      act: async (c: ToolCall) => {
        s.acted.push(c.id ?? "")
        if (c.id?.startsWith("d")) { const n = Number(c.id.slice(1)); s.picked = s.picked.length === 1 && n > s.picked[0] ? [s.picked[0], n] : [n] }
        return { ok: true, note: "the page changed", changed: true }
      },
      ask: async () => { const c = calls.shift(); return c ? { ok: true, call: c, verdict: { cls: "free", reason: "entry" }, target: null } : { ok: true, call: { tool: "done", summary: "x" }, verdict: { cls: "free", reason: "read" } } },
      save: async () => {}, entries: async () => [], policy: { amazon: true }, maxSteps: 10, settleMs: 0
    } as unknown as RunnerIO
    const st = newState("w", "2 nights", lang, "https://hotels.example/es/reservation/x/")
    st.plan = { steps: [], questions: [], perms: [], self: [], prices: [], approved: true, booking: { kind: "stay", date: "2026-12-02", dateEnd: "2026-12-04", window: "first_free", from: "09:00", until: "21:00", personal: false, minutes: 0 } } as never
    st.staySet = { in: "2026-12-02", out: "2026-12-04" }
    st.sawDate = true
    const done = await drive(st, io)
    const lines = done.log.map((l) => l.result ?? "")
    assert.ok(lines.some((l) => /^refused: the page held another stay .*read the page and press again/.test(l)), `${lang}: ${lines.join(" | ")}`)
    assert.deepEqual(s.picked, [2, 4], `${lang} repaired`)
    // The press goes after the repair: acted, or its own «Do it?» card (the device's class for that button).
    assert.ok(s.acted.includes("go") || (done.status === "confirm" && done.pending?.call.id === "go"), `${lang} the press went after the repair: ${lines.join(" | ")}`)
  }
})
