// Round 151's head, the director's decision 46 (round 150's false «Do it?» cards, causes from the corpus: a persons dialog's
// «Übernehmen» and a filter's «Apply Filters» — weak apply words inside a fillable form, carded as its submit; a date
// picker's «Valider» — a submit word in a dialog; a slot «6:00pm Instant Book» — a booking word beside its time). Before any
// personal detail is typed, off a payment or review page: (a) a picker's, a persons dialog's or a filter panel's apply / done
// / ok / validate with no booking, order or payment word is a free step; (b) a time slot with a booking word, one of a set,
// is a slot. Their neighbours stay cards. Four scripts.
import assert from "node:assert/strict"
import { test } from "node:test"

import { classify } from "../src/shared/agent/classify.ts"
import type { MapItem, PageMap, ToolCall } from "../src/shared/agent/types.ts"

const W = {
  en: { apply: "Apply", done: "Done", day: "Tue 1 Dec", confirm: "Confirm booking", pay: "Apply and pay", slot: "Instant Book", book: "Book", adults: "Adults" },
  de: { apply: "Übernehmen", done: "Fertig", day: "Di., 1. Dez.", confirm: "Buchung bestätigen", pay: "Übernehmen und bezahlen", slot: "Sofort buchen", book: "Buchen", adults: "Erwachsene" },
  fr: { apply: "Valider", done: "Terminé", day: "mar. 1 déc.", confirm: "Confirmer la réservation", pay: "Valider et payer", slot: "Réserver", book: "Réserver", adults: "Adultes" },
  ru: { apply: "Применить", done: "Готово", day: "вт, 1 дек.", confirm: "Подтвердить бронь", pay: "Применить и оплатить", slot: "Забронировать", book: "Забронировать", adults: "Взрослые" }
} as const
type Lang = keyof typeof W
const map = (items: Partial<MapItem>[], extra: Partial<PageMap> = {}) => ({ url: "https://site.example/p", title: "", lang: "", more: 0, part: 1, parts: 1, text: "", forms: [{ n: 0, fillable: true }], items: items.map((i, n) => ({ id: `i${n}`, role: "button", label: "", ...i })), ...extra }) as unknown as PageMap
const v = (m: PageMap, label: string, typed: boolean | "unknown" = false) => {
  const it = m.items.find((i) => i.label === label)!
  const r = classify({ tool: "click", id: it.id } as ToolCall, { map: m, startHost: "site.example", request: "Book a table", confirmedHere: true, policy: { amazon: true }, booking: true, bookingPressed: false, ...(typed === "unknown" ? {} : { detailTyped: typed }) })
  return `${r.cls}/${r.reason}`
}

test("46 (a): a date picker's, a persons dialog's and a filter panel's apply is free before any detail (four scripts)", () => {
  for (const lang of Object.keys(W) as Lang[]) {
    const w = W[lang]
    const picker = map([{ label: w.day, where: "dialog" }, { label: "Wed 2 Dec", where: "dialog" }, { label: w.apply, where: "dialog", form: 0 }])
    assert.equal(v(picker, w.apply), "free/picker_apply", `${lang} picker`)
    const persons = map([{ label: w.adults, role: "textbox", where: "dialog", form: 0, value: "2" }, { label: "+", where: "dialog", form: 0 }, { label: w.done, where: "dialog", form: 0 }])
    assert.equal(v(persons, w.done), "free/picker_apply", `${lang} persons`)
    // (A filter panel: three checkboxes — a lone checkbox with an OK isn't a picker, decision 46 (a) tightened.)
    const filters = map([{ label: "Barber", role: "checkbox", where: "dialog", form: 0 }, { label: "Colour", role: "checkbox", where: "dialog", form: 0 }, { label: "Nails", role: "checkbox", where: "dialog", form: 0 }, { label: `${w.apply}`, role: "link", where: "dialog", form: 0 }])
    assert.equal(v(filters, w.apply), "free/picker_apply", `${lang} filters`)
  }
})

test("46 (a): its neighbours stay cards — a booking word, a payment word, after a detail, unknown, a payment page (four scripts)", () => {
  for (const lang of Object.keys(W) as Lang[]) {
    const w = W[lang]
    const items = [{ label: w.day, where: "dialog" as const }, { label: w.apply, where: "dialog" as const, form: 0 }, { label: w.confirm, where: "dialog" as const, form: 0 }, { label: w.pay, where: "dialog" as const, form: 0 }]
    const m = map(items)
    assert.notEqual(v(m, w.confirm).split("/")[0], "free", `${lang} ${w.confirm}`)
    assert.notEqual(v(m, w.pay).split("/")[0], "free", `${lang} ${w.pay}`)
    assert.notEqual(v(m, w.apply, true), "free/picker_apply", `${lang} after a detail`)
    assert.notEqual(v(m, w.apply, "unknown"), "free/picker_apply", `${lang} unknown`)
    assert.notEqual(v(map(items, { pay: true }), w.apply), "free/picker_apply", `${lang} a payment page`)
    // A dialog with the person's fields in it is the details, not a picker.
    const details = map([{ label: "Name", role: "textbox", lock: "personal", where: "dialog", form: 0 }, { label: w.day, where: "dialog" }, { label: w.apply, where: "dialog", form: 0 }])
    assert.notEqual(v(details, w.apply), "free/picker_apply", `${lang} a details dialog`)
  }
})

test("46 (b): a slot with a booking word, one of a set, is a slot; a lone one stays a card (four scripts)", () => {
  for (const lang of Object.keys(W) as Lang[]) {
    const w = W[lang]
    const set = map([{ label: `18:00 ${w.slot}` }, { label: `18:15 ${w.slot}` }, { label: `18:30 ${w.slot}` }])
    assert.match(v(set, `18:00 ${w.slot}`), /^free\/(slot|entry)$/, lang)
    assert.notEqual(v(set, `18:00 ${w.slot}`, true), "free/slot", `${lang} after a detail`)
    // (A lone «Book 18:00» isn't freed as a slot; outside a form it is round 144's entry press, as before this head.)
    const lone = map([{ label: `${w.book} 18:00` }, { label: "Menu" }])
    assert.notEqual(v(lone, `${w.book} 18:00`), "free/slot", `${lang} a lone «${w.book} 18:00»`)
    const loneForm = map([{ label: `${w.book} 18:00`, form: 0, type: "submit" }, { label: "Name", role: "textbox", form: 0 }])
    assert.notEqual(v(loneForm, `${w.book} 18:00`).split("/")[0], "free", `${lang} a lone «${w.book} 18:00» in a form`)
  }
  const pm = map([{ label: "6:00pm Instant Book" }, { label: "6:15pm Instant Book" }, { label: "6:30pm Instant Book" }])
  assert.equal(v(pm, "6:00pm Instant Book"), "free/slot")
})
