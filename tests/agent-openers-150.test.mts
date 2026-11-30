// Round 150's head, decision 38 from round 149's replay (the round's corpus run through set_dates offline): an opener's word
// counts only as a whole word («Datenschutz», «Standortdaten» held «date»), and only on a field's label or a short button's —
// never a product's or an event's title («Entrada para el espectáculo WAH»); a date after «valid until» is no day control
// («31 Aralık 2026 tarihine kadar geçerli»); a range chip whose first day has passed is never pressed («SUN 29 –»). Four scripts.
import assert from "node:assert/strict"
import { test } from "node:test"

import { setDates, type DatesIO } from "../src/shared/agent/setdates.ts"
import type { MapItem, PageMap } from "../src/shared/agent/types.ts"

function run(items: MapItem[], today = "2026-11-30") {
  const s = { presses: [] as string[] }
  const io: DatesIO = {
    map: async () => ({ url: "https://site.example/x", title: "", lang: "", forms: [], more: 0, part: 1, parts: 1, text: "", items }) as PageMap,
    press: async (item) => { s.presses.push(item.label); return "done" },
    type: async () => "done", stopped: async () => false
  }
  return setDates({ date: "2026-12-01", end: "2026-12-03", byDays: true, today }, io).then(() => s.presses)
}
const b = (label: string, role = "button") => ({ id: label, role, label }) as MapItem

test("38 (replay): words inside other words, titles and validities open nothing (four scripts)", async () => {
  const pages: Record<string, MapItem[]> = {
    de: [b("Datenschutz", "link"), b("Sicherheit & Datenschutz.", "link"), b("Details anzeigen, Verwendung genauer Standortdaten")],
    es: [b("Entrada para el espectáculo WAH", "link"), b("Entrada al museo LEGENDS: The Home of Football", "link")],
    tr: [b("31 Aralık 2026 tarihine kadar geçerli", "link"), b("30 Kasım 2026 tarihine kadar geçerli", "link")],
    en: [b("SUN 29 –"), b("Valid until 31 December 2026", "link"), b("Authors of the month", "link")]
  }
  for (const [lang, items] of Object.entries(pages)) assert.deepEqual(await run(items), [], lang)
})

test("38 (replay): the openers the round's real pages used still open (four scripts)", async () => {
  const pages: Record<string, string> = {
    es: "Check-in, 30 nov 2026", en: "Select dates Check-in date — Check-out date", de: "Anreisedatum", tr: "Gidiş tarihi"
  }
  for (const [lang, label] of Object.entries(pages)) assert.deepEqual(await run([b(label)]), [label], lang)
  assert.deepEqual(await run([b("Añade tus fechas")]), ["Añade tus fechas"])
  assert.deepEqual(await run([b("Datum", "textbox")]), ["Datum"])
  // (Spans run together: «Select datesMon 30 Nov — Wed 2 Dec», a stay list's own opener.)
  assert.deepEqual(await run([b("Select datesMon 30 Nov — Wed 2 Dec")]), ["Select datesMon 30 Nov — Wed 2 Dec"])
})

test("38 (replay): a range chip whose first day is today or later is a day like any other", async () => {
  assert.deepEqual(await run([b("TUE 1 –")]), ["TUE 1 –"])
})
