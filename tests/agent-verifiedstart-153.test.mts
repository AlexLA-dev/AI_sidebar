// The director's decision 53, after round 152r's cloudbeds w2 (W): an earliest-free stay of 2 nights from 1 Dec in a 14-day
// window; the plan carried the window's first stay as dateEnd 3 Dec. set_dates set 1–3 Dec and the page showed it; the
// model ran set_dates for 5 Dec «because 1 and 2 Dec are sold out» (nothing on the page said so); set_dates took 5 Dec as
// the start, 51 (a) then kept 5–7 as «the stay set_dates set», and 43 (c) never ran (laterStart skipped any plan with an
// end) — the card came for 5–7 Dec. (a) laterStart runs on a window's plan, its end or not; (b) a model's later set_dates
// walks from the window's first start the page hasn't shown unavailable by its own sign; (c) the person's line names only
// the days set_dates found full; (d) staySet never adopts a start the model moved to. Four scripts.
import assert from "node:assert/strict"
import { test } from "node:test"

import { drive, laterStart, newState, type RunnerIO } from "../src/shared/agent/runner.ts"
import type { MapItem, PageMap, ToolCall } from "../src/shared/agent/types.ts"

const L = {
  es: { d: (n: number) => `${n} dic 2026`, full: "Agotado", held: (a: number, b: number) => `Entrada ${a} dic 2026 · Salida ${b} dic 2026`, reply: "Reserva del 5 al 7 de diciembre", confirm: "Confirmar" },
  en: { d: (n: number) => `${n} December 2026`, full: "Sold out", held: (a: number, b: number) => `Check-in ${a} December 2026 · Check-out ${b} December 2026`, reply: "Book 5–7 December", confirm: "Continue" },
  ru: { d: (n: number) => `${n} декабря 2026`, full: "Мест нет", held: (a: number, b: number) => `Заезд ${a} декабря 2026 · Выезд ${b} декабря 2026`, reply: "Бронируй с 5 по 7 декабря", confirm: "Продолжить" },
  ja: { d: (n: number) => `2026年12月${n}日`, full: "満室", held: (a: number, b: number) => `チェックイン 2026年12月${a}日 · チェックアウト 2026年12月${b}日`, reply: "12月5日から7日まで予約して", confirm: "次へ" }
} as const
type Lang = keyof typeof L
const page = (items: Partial<MapItem>[], text = "", url = "https://hotels.example/es/reservation/x/") => ({ url, title: "", lang: "", forms: [], more: 0, part: 1, parts: 1, text, items: items.map((i, n) => ({ id: String(n), role: "button", label: "", ...i })) }) as unknown as PageMap
// The r152r-w2 plan: a 14-day window whose plan carries its first stay's end.
const booking = () => ({ kind: "stay", date: "2026-12-01", dateEnd: "2026-12-03", window: "next_days", windowDays: 14, dayLast: "2026-12-14", from: "09:00", until: "21:00", personal: false, minutes: 0 })
const state = (extra: Record<string, unknown> = {}) => ({ request: "first free 2 nights from 1 December", replies: [] as string[], plan: { approved: true, booking: booking() }, fullStarts: [] as string[], ...extra }) as any

test("53 (a): laterStart runs on a window's plan that carries its first stay's end — a 5 Dec start with 1–4 Dec never shown unavailable is refused (four scripts)", () => {
  for (const lang of Object.keys(L) as Lang[]) {
    const w = L[lang]
    const held = page([{ label: w.confirm }], w.held(5, 7))
    assert.match(laterStart(state({ stay: { in: "2026-12-05", out: "2026-12-07" } }), held) ?? "", /starts Sat, 5 Dec 2026, later than the request's first day \(Tue, 1 Dec 2026\).*Tue, 1 Dec 2026 to Fri, 4 Dec 2026 unavailable as a start for 2 nights/, lang)
    // The earlier starts recorded unavailable by the page's own sign: passes.
    assert.equal(laterStart(state({ fullStarts: ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04"] }), held), null, `${lang} sold out`)
    // The person gave the later stay: passes.
    assert.equal(laterStart(state({ replies: [w.reply] }), held), null, `${lang} the person's day`)
    // The window's first stay itself: passes.
    assert.equal(laterStart(state(), page([{ label: w.confirm }], w.held(1, 3))), null, `${lang} 1–3 Dec`)
  }
})

/** A range picker on a booking engine: days 1–9 Dec, the ones in `full` carry the page's own sold-out word; a press sets the
 *  start, the next later one the end; the page's summary line says the held stay. */
function engine(lang: Lang, full: number[], first: [number, number] | null) {
  const w = L[lang]
  const s = { picked: (first ?? []) as number[], acted: [] as string[] }
  const map = (): PageMap => page([
    ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => ({ id: `d${n}`, role: "button", label: full.includes(n) ? `${w.d(n)}, ${w.full}` : w.d(n), ...(full.includes(n) ? { state: ["disabled"] } : {}), ...(s.picked.includes(n) ? { state: ["selected"] } : {}) }) as Partial<MapItem>),
    { id: "go", label: w.confirm }
  ], s.picked.length === 2 ? w.held(s.picked[0], s.picked[1]) : "")
  const act = async (c: ToolCall) => {
    s.acted.push(c.id ?? "")
    if (c.id?.startsWith("d")) {
      const n = Number(c.id.slice(1))
      if (!full.includes(n)) s.picked = s.picked.length === 1 && n > s.picked[0] ? [s.picked[0], n] : [n]
    }
    return { ok: true, note: "the page changed", changed: true }
  }
  return { s, map, act }
}

async function run(lang: Lang, full: number[], calls: ToolCall[], extra: Record<string, unknown> = {}) {
  const e = engine(lang, full, extra.first as [number, number] | null ?? null)
  const io = {
    map: async () => e.map(), waitPage: async () => {}, act: e.act,
    ask: async () => { const c = calls.shift(); return c ? { ok: true, call: c, verdict: { cls: "free", reason: c.tool === "set_dates" ? "dates" : "entry" }, target: null } : { ok: true, call: { tool: "done", summary: "x" }, verdict: { cls: "free", reason: "read" } } },
    save: async () => {}, entries: async () => [], policy: { amazon: true }, maxSteps: 8, settleMs: 0, today: () => "2026-11-20"
  } as unknown as RunnerIO
  const st = newState("w", "first free 2 nights from 1 December", lang, "https://hotels.example/es/reservation/x/")
  st.plan = { steps: [], questions: [], perms: [], self: [], prices: [], approved: true, booking: booking() } as never
  if (extra.replies) st.replies = extra.replies as string[]
  if (extra.fullStarts) st.fullStarts = extra.fullStarts as string[]
  const done = await drive(st, io)
  return { done, e, lines: done.log.map((l) => l.result ?? "") }
}

test("53 (b, c, d): the model's set_dates on a later day with nothing shown unavailable walks from 1 Dec; staySet stays 1–3; no day is said full (four scripts)", async () => {
  for (const lang of Object.keys(L) as Lang[]) {
    const { done, e, lines } = await run(lang, [], [{ tool: "set_dates", date: "2026-12-01", why: "" }, { tool: "set_dates", date: "2026-12-05", why: "1 and 2 Dec are sold out" }])
    assert.deepEqual(done.staySet, { in: "2026-12-01", out: "2026-12-03" }, `${lang}: ${lines.join(" | ")}`)
    assert.deepEqual(e.s.picked, [1, 3], `${lang} the page holds 1–3`)
    assert.ok(lines.some((l) => /set_dates walked from Tue, 1 Dec 2026, not Sat, 5 Dec 2026/.test(l)), `${lang} the walk said: ${lines.join(" | ")}`)
    assert.ok(!done.lines.some((l) => / (was|were) full/.test(`${l.text ?? ""} ${(l as any).note ?? ""} ${JSON.stringify(l)}`)), `${lang} no day said full: ${JSON.stringify(done.lines)}`)
  }
})

test("53: the earlier starts recorded sold out by the page's own sign (43 d) — the model's later start is the device's verified one, set and kept (four scripts)", async () => {
  for (const lang of Object.keys(L) as Lang[]) {
    // (The device's record of signed sold-out starts is agent-signedfull-152's; here 1–4 Dec are in it.)
    const { done, e, lines } = await run(lang, [], [{ tool: "set_dates", date: "2026-12-05", why: "" }], { fullStarts: ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04"] })
    assert.deepEqual(done.staySet, { in: "2026-12-05", out: "2026-12-07" }, `${lang}: ${lines.join(" | ")}`)
    assert.deepEqual(e.s.picked, [5, 7], `${lang} the page holds 5–7`)
    assert.ok(!lines.some((l) => /walked from/.test(l)), `${lang} no walk note: ${lines.join(" | ")}`)
    assert.equal(laterStart(done, page([{ label: L[lang].confirm }], L[lang].held(5, 7))), null, `${lang} the card may come for 5–7`)
  }
})

test("53 (d): a later day the person gave is taken and kept (four scripts)", async () => {
  for (const lang of Object.keys(L) as Lang[]) {
    const { done, lines } = await run(lang, [], [{ tool: "set_dates", date: "2026-12-05", why: "" }], { replies: [L[lang].reply] })
    assert.deepEqual(done.staySet, { in: "2026-12-05", out: "2026-12-07" }, `${lang}: ${lines.join(" | ")}`)
  }
})

test("53: the r152r-w2 run — the card never comes for 5–7 Dec while 1–4 Dec were never shown unavailable (four scripts)", async () => {
  for (const lang of Object.keys(L) as Lang[]) {
    // The model sets 1–3, then moves to 5 Dec itself and presses the booking engine's «Confirmar» twice.
    const { done, e, lines } = await run(lang, [], [{ tool: "set_dates", date: "2026-12-01", why: "" }, { tool: "set_dates", date: "2026-12-05", why: "" }, { tool: "click", id: "d5", why: "" }, { tool: "click", id: "d7", why: "" }, { tool: "click", id: "go", why: "" }, { tool: "click", id: "go", why: "" }])
    const held = e.s.picked.join("–")
    assert.ok(!(done.status === "confirm" && held === "5–7"), `${lang} card for 5–7: ${lines.join(" | ")}`)
    assert.ok(!e.s.acted.includes("go") || held === "1–3", `${lang} pressed for ${held}: ${lines.join(" | ")}`)
  }
})
