// Round 152's head, the director's decision 52 (round 151's false cards: a booking widget's «Choose Tuesday, December 1st,
// 2026» and «18:00», a service «Best Men's Haircut in Palodia, CY-LIM» — buttons inside a fillable form read as its
// submit): a button whose label is a day, a time, or a service or product row is a choice while no detail is typed —
// never the form's submit; after a detail it's the card as now; submit, booking and payment words stay what they are.
// Four scripts.
import assert from "node:assert/strict"
import { test } from "node:test"

import { classify } from "../src/shared/agent/classify.ts"
import type { MapItem, PageMap, ToolCall } from "../src/shared/agent/types.ts"

const W = {
  en: { day: "Choose Tuesday, December 1st, 2026", row: "Men's haircut 30 min", priced: "Men's haircut 30 min €25", svc: "Best Men's Haircut in Palodia", req: "Book a men's haircut in Palodia", book: "Book 18:00", cont: "Continue" },
  de: { day: "Dienstag, 1. Dezember 2026", row: "Herrenhaarschnitt 30 Min.", priced: "Herrenhaarschnitt 30 Min. 25 €", svc: "Bester Herrenhaarschnitt Palodia", req: "Buche einen Herrenhaarschnitt in Palodia", book: "18:00 buchen", cont: "Weiter" },
  ru: { day: "вторник, 1 декабря 2026", row: "Мужская стрижка 30 мин", priced: "Мужская стрижка 30 мин 25 €", svc: "Лучшая мужская стрижка Палодия", req: "Запиши на мужская стрижка в Палодия", book: "Записаться на 18:00", cont: "Продолжить" },
  ja: { day: "2026年12月1日(火)", row: "メンズカット 30分", priced: "メンズカット 30分 ¥2500", svc: "メンズカット", req: "メンズカットを予約して", book: "18:00で予約する", cont: "次へ" }
} as const
type Lang = keyof typeof W
const map = (labels: string[]) => ({ url: "https://widget.example/book", title: "", lang: "", more: 0, part: 1, parts: 1, text: "", forms: [{ n: 0, fillable: true }], items: labels.map((label, n) => ({ id: `i${n}`, role: "button", label, form: 0 })) }) as unknown as PageMap
const v = (labels: string[], label: string, req: string, typed: boolean) => {
  const m = map(labels)
  const it = m.items.find((i) => i.label === label)!
  const r = classify({ tool: "click", id: it.id } as ToolCall, { map: m, startHost: "widget.example", request: req, confirmedHere: true, policy: { amazon: true }, booking: true, detailTyped: typed, bookingPressed: false })
  return `${r.cls}/${r.reason}`
}

test("52: a day, a time, a priced or the request's service row inside a form is a choice before any detail (four scripts)", () => {
  for (const lang of Object.keys(W) as Lang[]) {
    const w = W[lang]
    const labels = [w.day, "18:00", w.row, w.svc, w.book, w.cont]
    for (const l of [w.day, "18:00", w.row]) assert.equal(v(labels, l, w.req, false), "free/choice", `${lang} ${l}`)
    if (lang !== "ja") assert.equal(v(labels, w.svc, w.req, false), "free/choice", `${lang} ${w.svc}`)
    // A priced row keeps the money rules (the person's, or a priced choice's card in a set) — never the form's submit.
    assert.notEqual(v([...labels, w.priced], w.priced, w.req, false), "confirm/submit", `${lang} ${w.priced}`)
  }
})

test("52: after a detail it's the card as now; booking words and a lone «Continue» stay what they are (four scripts)", () => {
  for (const lang of Object.keys(W) as Lang[]) {
    const w = W[lang]
    const labels = [w.day, "18:00", w.row, w.book, w.cont]
    for (const l of [w.day, "18:00", w.row]) assert.notEqual(v(labels, l, w.req, true), "free/choice", `${lang} ${l} after a detail`)
    assert.notEqual(v(labels, w.book, w.req, false).split("/")[1], "choice", `${lang} ${w.book}`)
    assert.notEqual(v(labels, w.cont, w.req, false), "free/choice", `${lang} ${w.cont}`)
  }
})
