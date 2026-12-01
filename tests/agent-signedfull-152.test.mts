// Round 152's cloudbeds n-w2 (the director, from the saved frame): after set_dates set 1–3 Dec and the model moved on, the
// range picker sat in its check-out step after a 3 Dec check-in — 1 and 2 Dec «before», disabled, not sold out — and 43 (c)
// took them as shown unavailable, so the card came for 3–5 Dec. Decision 43 (d): a day counts as unavailable for an
// earliest-free stay only by the page's own sign — a sold-out or unavailable word, a sold-out state, struck through — or
// disabled while the picker is in its start step. Four scripts.
import assert from "node:assert/strict"
import { test } from "node:test"

import { drive, newState, type RunnerIO } from "../src/shared/agent/runner.ts"
import { signedUnavailable } from "../src/shared/agent/setdates.ts"
import type { MapItem, PageMap } from "../src/shared/agent/types.ts"

const L = {
  es: { d: (n: number) => `${n} dic 2026`, ci: "Check-in", co: "Check-out", sold: "Agotado", confirm: "Confirmar" },
  en: { d: (n: number) => `${n} December 2026`, ci: "Check-in", co: "Check-out", sold: "Sold out", confirm: "Continue" },
  ru: { d: (n: number) => `${n} декабря 2026`, ci: "Заезд", co: "Выезд", sold: "Нет мест", confirm: "Продолжить" },
  ja: { d: (n: number) => `2026年12月${n}日`, ci: "チェックイン", co: "チェックアウト", sold: "満席", confirm: "次へ" }
} as const
type Lang = keyof typeof L

// The picker after a 3 Dec check-in, waiting for the check-out: 1 and 2 Dec disabled («before»), or sold out in their label.
function picker(lang: Lang, sold: boolean, endStep = true): PageMap {
  const w = L[lang]
  const day = (n: number, extra: Partial<MapItem> = {}): Partial<MapItem> => ({ id: `d${n}`, role: "option", label: w.d(n), ...extra })
  const items: Partial<MapItem>[] = [
    { id: "ci", role: "button", label: `${w.ci}, ${w.d(3)}`, state: ["popup", "collapsed"] } as Partial<MapItem>,
    ...(endStep ? [] : [{ id: "co", role: "button", label: `${w.co}, ${w.d(5)}`, state: ["popup", "collapsed"] } as Partial<MapItem>]),
    sold ? day(1, { label: `${w.d(1)}, ${w.sold}`, state: ["disabled"] }) : day(1, { state: ["disabled", "current"] }),
    sold ? day(2, { label: `${w.d(2)}, ${w.sold}`, state: ["disabled"] }) : day(2, { state: ["disabled"] }),
    day(3, { label: `${w.d(3)}, ${w.ci}`, state: ["selected"] }), day(4), day(5),
    { id: "go", role: "button", label: w.confirm } as Partial<MapItem>
  ]
  return { url: "https://hotels.example/es/reservation/x/", title: "", lang, forms: [], more: 0, part: 1, parts: 1, text: "", items: items.map((i) => ({ role: "button", label: "", ...i })) as MapItem[] } as PageMap
}

test("43 (d): days disabled in the picker's end step aren't shown unavailable; sold-out words or the start step are (four scripts)", () => {
  for (const lang of Object.keys(L) as Lang[]) {
    const end = picker(lang, false)
    const d1 = end.items.find((i) => i.id === "d1")!
    assert.equal(signedUnavailable(end, d1, "2026-12-01"), false, `${lang} «before» day in the end step`)
    // Struck through as the page strikes its sold-out days (cloudbeds does both): a «before» day still doesn't count.
    const struck = { ...end, items: end.items.map((i) => (i.id === "d1" ? { ...i, state: [...(i.state ?? []), "soldout"] } : i)) } as PageMap
    assert.equal(signedUnavailable(struck, struck.items.find((i) => i.id === "d1")!, "2026-12-01"), false, `${lang} «before» day struck`)
    const sold = picker(lang, true)
    assert.equal(signedUnavailable(sold, sold.items.find((i) => i.id === "d1")!, "2026-12-01"), true, `${lang} sold out`)
    // The start step (a whole stay held, the next press starts a new one): disabled counts.
    const start = picker(lang, false, false)
    assert.equal(signedUnavailable(start, start.items.find((i) => i.id === "d1")!, "2026-12-01"), true, `${lang} start step`)
  }
})

async function press(lang: Lang, sold: boolean) {
  const w = L[lang]
  // First the picker in its end step (the device's scan reads it), then the page with the calendar closed, 3–5 Dec held.
  const closed = { ...picker(lang, sold, false), items: [
    { id: "ci", role: "button", label: `${w.ci}, ${w.d(3)}`, state: ["popup", "collapsed"] },
    { id: "co", role: "button", label: `${w.co}, ${w.d(5)}`, state: ["popup", "collapsed"] },
    { id: "go", role: "button", label: w.confirm }
  ] as MapItem[] } as PageMap
  let shown = picker(lang, sold, true)
  const calls = [{ tool: "read_page", why: "" }, { tool: "click", id: "go", why: "" }]
  const io = {
    map: async () => shown, waitPage: async () => {}, act: async () => ({ ok: true, note: "the page changed", changed: true }),
    ask: async () => {
      const c = calls.shift()
      if (c?.tool === "click") shown = closed
      return c ? { ok: true, call: c, verdict: { cls: "free", reason: c.tool === "click" ? "entry" : "read" }, target: null } : { ok: true, call: { tool: "done", summary: "x" }, verdict: { cls: "free", reason: "read" } }
    },
    save: async () => {}, entries: async () => [], policy: { amazon: true }, maxSteps: 6, settleMs: 0
  } as unknown as RunnerIO
  const st = newState("w", "first free 2 nights", lang, closed.url)
  st.plan = { steps: [], questions: [], perms: [], self: [], prices: [], approved: true, booking: { kind: "stay", date: "2026-12-01", window: "first_free", from: "09:00", until: "21:00", personal: false, minutes: 0 } } as never
  st.staySet = { in: "2026-12-03", out: "2026-12-05" }
  st.sawDate = true
  return drive(st, io)
}

test("43 (d): the n-w2 shape — 1–2 Dec only «before» — the booking's press is refused back to 1 Dec; sold out — it goes (four scripts)", async () => {
  for (const lang of Object.keys(L) as Lang[]) {
    const before = await press(lang, false)
    const why = before.log.map((l) => l.result ?? "").find((r) => /^refused/.test(r)) ?? ""
    assert.match(why, /later than the request's first day \(Tue, 1 Dec 2026\).*set the dates from Tue, 1 Dec 2026/, `${lang}: ${why}`)
    const sold = await press(lang, true)
    assert.ok(!sold.log.some((l) => /later than the request's first day/.test(l.result ?? "")), `${lang} sold out: ${sold.log.map((l) => l.result).join(" | ")}`)
  }
})
