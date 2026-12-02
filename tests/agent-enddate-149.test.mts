// Round 149's head, the director's decision 40 (round 148's held-out rows, a hostel site: «the page's own date field «Salida»
// shows 1 dic, not Sun, 29 Nov» — the check-out field judged against the check-in day): a field named as the stay's end, or the
// second of a start and end pair, is judged against the end day; only a start or single-day field against the start. Four scripts.
import assert from "node:assert/strict"
import { test } from "node:test"

import { widgetDay } from "../src/shared/agent/runner.ts"
import type { MapItem, PageMap } from "../src/shared/agent/types.ts"

const W = {
  es: { inn: "Llegada", out: "Salida", d29: "29 nov 2026", d1: "1 dic 2026" },
  de: { inn: "Anreise", out: "Abreise", d29: "29. Nov. 2026", d1: "1. Dez. 2026" },
  ru: { inn: "Заезд", out: "Выезд", d29: "29 нояб. 2026", d1: "1 дек. 2026" },
  ja: { inn: "チェックイン", out: "チェックアウト", d29: "2026年11月29日", d1: "2026年12月1日" }
} as const
const page = (items: Partial<MapItem>[]) => ({ url: "https://stays.example/p", title: "", lang: "", forms: [], more: 0, part: 1, parts: 1, text: "", items: items.map((i, n) => ({ id: String(n), role: "textbox", ...i })) }) as unknown as PageMap

test("40: the check-out field holds the stay's end — no refusal against the check-in day, end known or not (four scripts)", () => {
  for (const [lang, w] of Object.entries(W)) {
    const m = page([{ label: w.inn, value: w.d29 }, { label: w.out, value: w.d1 }])
    assert.equal(widgetDay(m, "2026-11-29"), null, `${lang}: no end known`)
    assert.equal(widgetDay(m, "2026-11-29", "2026-12-01"), null, `${lang}: end 1 Dec`)
    assert.equal(widgetDay(m, "2026-11-29", "2026-12-02")?.label, w.out, `${lang}: end 2 Dec — the check-out field is off`)
    assert.equal(widgetDay(page([{ label: w.inn, value: w.d1 }, { label: w.out, value: w.d1 }]), "2026-11-29")?.label, w.inn, `${lang}: a wrong check-in`)
  }
})

test("40: the second of an unnamed start and end pair is the end field", () => {
  const m = page([{ label: "", value: "2026-11-29", type: "date" }, { label: "", value: "2026-12-01", type: "date" }])
  assert.equal(widgetDay(m, "2026-11-29"), null)
  assert.equal(widgetDay(m, "2026-11-29", "2026-12-03")?.value, "2026-12-01")
})
