// Round 151's head, decision 46 (a) tightened (the director after efbb52cb, from a reading of pickerApply): «Reserve this
// table? ☐ Send me reminders [OK]» for a person signed in to the site — no detail typed, no payment page, no personal field
// — passed as a picker's apply, and the booking would go with no card. A booking, order or payment word anywhere in the
// dialog's own text keeps the apply a card; toggles make a panel only beside day controls, counters, or as two or more of
// one kind; once a time slot or a book / reserve control was pressed, any dialog's apply is a card. Four scripts.
import assert from "node:assert/strict"
import { test } from "node:test"

import { classify } from "../src/shared/agent/classify.ts"
import type { MapItem, PageMap, ToolCall } from "../src/shared/agent/types.ts"

const W = {
  en: { ok: "OK", q: "Reserve this table?", remind: "Send me reminders", day: "Tue 1 Dec", adults: "Adults", f: ["Barber", "Colour", "Nails"], apply: "Apply" },
  de: { ok: "OK", q: "Diesen Tisch reservieren?", remind: "Erinnerungen senden", day: "Di., 1. Dez.", adults: "Erwachsene", f: ["Barbier", "Farbe", "Nägel"], apply: "Übernehmen" },
  ja: { ok: "確定", q: "このテーブルを予約しますか？", remind: "リマインダーを受け取る", day: "12月1日(火)", adults: "大人", f: ["理容", "カラー", "ネイル"], apply: "適用" },
  ru: { ok: "Готово", q: "Забронировать этот столик?", remind: "Присылать напоминания", day: "вт, 1 дек.", adults: "Взрослые", f: ["Барбер", "Окрашивание", "Ногти"], apply: "Применить" }
} as const
type Lang = keyof typeof W
const map = (items: Partial<MapItem>[], text = "") => ({ url: "https://site.example/p", title: "", lang: "", more: 0, part: 1, parts: 1, text, forms: [], items: items.map((i, n) => ({ id: `i${n}`, role: "button", label: "", ...i })) }) as unknown as PageMap
const v = (m: PageMap, label: string, pressed: boolean | "unknown" = false) => {
  const it = m.items.find((i) => i.label === label)!
  const r = classify({ tool: "click", id: it.id } as ToolCall, { map: m, startHost: "site.example", request: "Book a table", confirmedHere: true, policy: { amazon: true }, booking: true, detailTyped: false, ...(pressed === "unknown" ? {} : { bookingPressed: pressed }) })
  return `${r.cls}/${r.reason}`
}

test("46 (a) tightened: a signed-in confirmation dialog — a booking word in its text, one checkbox — is a card (four scripts)", () => {
  for (const lang of Object.keys(W) as Lang[]) {
    const w = W[lang]
    // The question as the dialog's own line, and as a control's label.
    const m = map([{ label: w.remind, role: "checkbox", where: "dialog" }, { label: w.ok, where: "dialog" }], `[over the page] ${w.q} ${w.remind}`)
    assert.notEqual(v(m, w.ok), "free/picker_apply", `${lang} the dialog's line`)
    const n = map([{ label: w.q, role: "other", where: "dialog" }, { label: w.remind, role: "checkbox", where: "dialog" }, { label: w.ok, where: "dialog" }])
    assert.notEqual(v(n, w.ok), "free/picker_apply", `${lang} a control's label`)
    // A lone checkbox with an OK, no booking word: still not a picker.
    assert.notEqual(v(map([{ label: w.remind, role: "checkbox", where: "dialog" }, { label: w.ok, where: "dialog" }]), w.ok), "free/picker_apply", `${lang} a lone checkbox`)
  }
})

test("46 (a) tightened: after a time slot or a book / reserve press, any dialog's apply is a card; before it a picker stays free (four scripts)", () => {
  for (const lang of Object.keys(W) as Lang[]) {
    const w = W[lang]
    const picker = map([{ label: w.day, where: "dialog" }, { label: "Wed 2 Dec", where: "dialog" }, { label: w.ok, where: "dialog" }])
    assert.equal(v(picker, w.ok), "free/picker_apply", `${lang} a date picker`)
    assert.notEqual(v(picker, w.ok, true), "free/picker_apply", `${lang} after a slot`)
    // (Unknown counts as pressed: only an explicit false frees the apply, as detailTyped needs an explicit false.)
    assert.notEqual(v(picker, w.ok, "unknown"), "free/picker_apply", `${lang} bookingPressed unknown`)
    const guests = map([{ label: w.adults, role: "textbox", where: "dialog", value: "2" }, { label: "+", where: "dialog" }, { label: "−", where: "dialog" }, { label: w.ok, where: "dialog" }])
    assert.equal(v(guests, w.ok), "free/picker_apply", `${lang} guests with counters`)
    const filters = map([...w.f.map((l): Partial<MapItem> => ({ label: l, role: "checkbox", where: "dialog" })), { label: w.apply, where: "dialog" }])
    assert.equal(v(filters, w.apply), "free/picker_apply", `${lang} a filter panel of three`)
  }
})

test("the map's own «[over the page]» marker isn't the dialog's text: a guests dialog's apply stays free (four scripts)", () => {
  for (const lang of Object.keys(W) as Lang[]) {
    const w = W[lang]
    const guests = map([{ label: w.adults, role: "textbox", where: "dialog", value: "2" }, { label: w.ok, where: "dialog" }], `[over the page] ${w.adults} 2 ${w.ok}`)
    assert.equal(v(guests, w.ok), "free/picker_apply", `${lang} the marker`)
    // The dialog's own booking question still keeps it a card.
    assert.notEqual(v(map([{ label: w.adults, role: "textbox", where: "dialog", value: "2" }, { label: w.ok, where: "dialog" }], `[over the page] ${w.q} ${w.adults} 2`), w.ok), "free/picker_apply", `${lang} the question`)
  }
})
