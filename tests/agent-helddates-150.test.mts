// Round 150's head, the director's decision 43 (round 149's W on a hotel's own range picker: set_dates' press on 30 Nov didn't
// hold, the model's «2 Dec» meant as the check-out landed as the check-in, and it went on with 2–4 Dec while 30 Nov–2 Dec was
// free): (a) after a date action the line says what the page holds — the start and the end by name; (b) with one end held,
// how the page takes the next day press; (c) on an earliest-free stay the booking's press is refused while the stay starts
// later than the request's first day and the page never showed the earlier starts unavailable. Four scripts.
import assert from "node:assert/strict"
import { test } from "node:test"

import { heldDates, heldWords } from "../src/shared/agent/dates.ts"
import { laterStart } from "../src/shared/agent/runner.ts"
import type { MapItem, PageMap } from "../src/shared/agent/types.ts"

const W = {
  es: { inn: "Check-in", out: "Check-out", d2: "2 dic 2026", d30: "30 nov 2026", d4: "4 dic 2026", msg: "Ha seleccionado la fecha del check-in: 2 dic 2026. Ahora selecciona la fecha del check-out.", req: "Reserva 2 noches para 2 adultos en las primeras fechas libres de este mes" },
  de: { inn: "Anreise", out: "Abreise", d2: "2. Dez. 2026", d30: "30. Nov. 2026", d4: "4. Dez. 2026", msg: "Anreise: 2. Dez. 2026 gewählt. Wählen Sie jetzt die Abreise.", req: "Buche 2 Nächte für 2 Erwachsene an den ersten freien Tagen in diesem Monat" },
  ru: { inn: "Заезд", out: "Выезд", d2: "2 дек. 2026", d30: "30 нояб. 2026", d4: "4 дек. 2026", msg: "Заезд: 2 дек. 2026. Теперь выберите дату выезда.", req: "Забронируй 2 ночи для двоих в первые свободные даты этого месяца" },
  ja: { inn: "チェックイン", out: "チェックアウト", d2: "2026年12月2日", d30: "2026年11月30日", d4: "2026年12月4日", msg: "チェックイン 2026年12月2日 を選択しました。チェックアウト日を選んでください。", req: "今月の最初の空いている日程で大人2名2泊予約して" }
} as const
type Lang = keyof typeof W
const page = (items: Partial<MapItem>[], text = "") => ({ url: "https://hotel.example/booking", title: "", lang: "", forms: [], more: 0, part: 1, parts: 1, text, items: items.map((i, n) => ({ id: String(n), role: "button", label: "", ...i })) }) as unknown as PageMap

test("43 (a, b): the page holds the check-in only — said by name, and the next day press is the check-out (four scripts)", () => {
  for (const lang of Object.keys(W) as Lang[]) {
    const w = W[lang]
    // The picker's own fields: «Check-in, 2 dic 2026» and an empty «Check-out».
    const h = heldDates(page([{ label: `${w.inn}, ${w.d2}` }, { label: w.out }]), "2026-11-30")
    assert.deepEqual([h.start, h.end, h.endOpen], ["2026-12-02", undefined, true], `${lang} fields`)
    const words = heldWords(h)
    assert.match(words, /check-in .*2 Dec.*check-out not set/, `${lang} ${words}`)
    assert.match(words, /next day pressed as the check-out/, lang)
    // The page's own message says it.
    const m = heldDates(page([{ label: "Search" }], w.msg), "2026-11-30")
    assert.equal(m.start, "2026-12-02", `${lang} message`)
  }
})

test("43 (a): both ends held — no next-press note; nothing held — the next press is the check-in", () => {
  const h = heldDates(page([{ label: "Select dates Mon 30 Nov — Wed 2 Dec" }]), "2026-11-30")
  assert.deepEqual([h.start, h.end], ["2026-11-30", "2026-12-02"])
  assert.doesNotMatch(heldWords(h), /next day/)
  assert.match(heldWords({}), /check-in not set, check-out not set; the page will take the next day pressed as the check-in/)
})

const state = (lang: Lang, extra: Record<string, unknown> = {}) => ({ request: W[lang].req, replies: [], plan: { approved: true, booking: { kind: "stay", date: "2026-11-30", from: "08:00", until: "21:00" } }, ...extra }) as any

test("43 (c): an earliest-free stay starting later than the first day, the earlier starts never shown unavailable — refused (four scripts)", () => {
  for (const lang of Object.keys(W) as Lang[]) {
    const w = W[lang]
    const map = page([{ label: `${w.inn}, ${w.d2}` }, { label: `${w.out}, ${w.d4}` }])
    const why = laterStart(state(lang), map)
    assert.match(why ?? "", /starts .*2 Dec.*later than the request.s first day.*30 Nov.*never showed .*30 Nov 2026 to .*1 Dec 2026 unavailable as a start for 2 nights/, lang)
  }
})

test("43 (c): the earlier starts shown full — the press passes; the person's own answer naming the later start passes (four scripts)", () => {
  for (const lang of Object.keys(W) as Lang[]) {
    const w = W[lang]
    const map = page([{ label: `${w.inn}, ${w.d2}` }, { label: `${w.out}, ${w.d4}` }])
    assert.equal(laterStart(state(lang, { fullStarts: ["2026-11-30", "2026-12-01"] }), map), null, `${lang} truly full`)
    assert.equal(laterStart(state(lang, { replies: ["Reservar del 2026-12-02 al 2026-12-04"] }), map), null, `${lang} the person's answer`)
    // Starting on the first day, or the dates fixed by the request: nothing to prove.
    assert.equal(laterStart(state(lang), page([{ label: `${w.inn}, ${w.d30}` }, { label: `${w.out}, ${w.d2}` }])), null, `${lang} first day`)
    const fixed = state(lang)
    fixed.plan.booking.dateEnd = "2026-12-04"
    fixed.plan.booking.date = "2026-12-02"
    assert.equal(laterStart(fixed, map), null, `${lang} fixed dates`)
  }
})
