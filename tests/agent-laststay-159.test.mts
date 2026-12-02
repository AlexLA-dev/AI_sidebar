// Decision 59, the director after r158gr-w1 (cloudbeds): the person answered «2–4 Dec», then, 2 Dec sold out, «5–7 Dec»;
// the device read the person's stay as 2–7 Dec (the earliest day across the answers, the latest) — it refused the right
// 5–7 Dec and set 2–7 Dec itself. The person's stay is the last answer that names days, read on its own; earlier answers
// are replaced, never merged; an answer naming one day only is a new check-in and keeps the request's nights. The same
// rule in wrongWant, bookingDays and the day-press check. Four scripts each.
import assert from "node:assert/strict"
import { test } from "node:test"

import { bookingDays, laterStart, personStay, stayHeldWrong, wrongWant } from "../src/shared/agent/runner.ts"
import type { MapItem, PageMap } from "../src/shared/agent/types.ts"

const page = (items: Partial<MapItem>[], text = "", url = "https://hotels.example/es/reservation/x/") => ({ url, title: "", lang: "", forms: [], more: 0, part: 1, parts: 1, text, items: items.map((i, n) => ({ id: String(n), role: "button", label: "", ...i })) }) as unknown as PageMap
const st = (request: string, replies: string[], booking: Record<string, unknown> = {}) => ({ request, replies, plan: { approved: true, booking: { kind: "stay", date: "2026-12-01", window: "next_days", dayLast: "2026-12-14", ...booking } } }) as any

const LANGS = [
  { lang: "es", req: "La primera estancia libre de 2 noches desde el 1 de diciembre", a1: "Reservar 2026-12-02 a 2026-12-04", a2: "Reservar 2026-12-05 a 2026-12-07", one: "Entonces el 5 de diciembre", none: "Sí, sigue", held: (a: number, b: number) => `Salamanca, ${a} dic 2026 - ${b} dic 2026 MXN 1,150`, book: "Añadir Tarifa estándar" },
  { lang: "en", req: "The first free 2 nights from 1 December", a1: "Book 2–4 December", a2: "Book 5–7 December", one: "Then from 5 December", none: "Yes, go on", held: (a: number, b: number) => `Double room, ${a} Dec 2026 – ${b} Dec 2026`, book: "Reserve" },
  { lang: "ru", req: "Первые свободные 2 ночи с 1 декабря", a1: "Забронируй 2–4 дек.", a2: "Забронируй с 5 по 7 декабря", one: "Тогда с 5 декабря", none: "Да, продолжай", held: (a: number, b: number) => `Номер, ${a} дек. 2026 – ${b} дек. 2026`, book: "Забронировать" },
  { lang: "ja", req: "12月1日から空いている最初の2泊", a1: "12月2日〜4日で予約", a2: "12月5日〜7日で予約", one: "では12月5日から", none: "はい、続けて", held: (a: number, b: number) => `ダブル 2026年12月${a}日〜2026年12月${b}日`, book: "予約する" },
]

test("two answered stays: the second replaces the first, never merged into 2–7 Dec (four scripts)", () => {
  for (const l of LANGS) {
    const s = st(l.req, [l.a1, l.a2])
    assert.deepEqual(personStay(s), { in: "2026-12-05", out: "2026-12-07", days: ["2026-12-05", "2026-12-07"] }, l.lang)
    assert.deepEqual(wrongWant(s), { in: "2026-12-05", out: "2026-12-07", whose: "the person gave" }, `${l.lang} wrongWant`)
    // The page holding the person's last stay passes; a page holding the merged 2–7 Dec, or the first answer's 2–4, doesn't.
    assert.equal(stayHeldWrong(s, page([{ label: l.book }], l.held(5, 7))), null, `${l.lang} 5–7 held`)
    assert.ok(stayHeldWrong(s, page([{ label: l.book }], l.held(2, 7))), `${l.lang} 2–7 held is refused`)
    assert.ok(stayHeldWrong(s, page([{ label: l.book }], l.held(2, 4))), `${l.lang} the first answer's 2–4 is refused`)
    assert.deepEqual(bookingDays(s, page([{ label: l.book }], l.held(5, 7))), { date: "2026-12-05" }, `${l.lang} bookingDays`)
    // The first answer's day is no longer the person's.
    assert.ok(!personStay(s)!.days.includes("2026-12-02"), `${l.lang} 2 Dec isn't the person's now`)
  }
})

test("neighbour: one answer of two days is that stay, as before (four scripts)", () => {
  for (const l of LANGS) {
    const s = st(l.req, [l.a1])
    assert.deepEqual(wrongWant(s), { in: "2026-12-02", out: "2026-12-04", whose: "the person gave" }, l.lang)
    assert.equal(stayHeldWrong(s, page([{ label: l.book }], l.held(2, 4))), null, `${l.lang} 2–4 held`)
    // A plan with its own check-out: the answered stay counts when the page shows both of its days.
    const withEnd = st(l.req, [l.a1], { dateEnd: "2026-12-03" })
    assert.deepEqual(bookingDays(withEnd, page([{ label: l.book }], l.held(2, 4))), { date: "2026-12-02", dateEnd: "2026-12-04" }, `${l.lang} with the plan's end`)
  }
})

test("neighbour: a second answer naming one day is a new check-in with the request's nights (four scripts)", () => {
  for (const l of LANGS) {
    // The request's «2 nights».
    const s = st(l.req, [l.a1, l.one])
    assert.deepEqual(personStay(s), { in: "2026-12-05", out: "2026-12-07", days: ["2026-12-05", "2026-12-07"] }, l.lang)
    assert.deepEqual(wrongWant(s), { in: "2026-12-05", out: "2026-12-07", whose: "the person gave" }, `${l.lang} wrongWant`)
    assert.equal(stayHeldWrong(s, page([{ label: l.book }], l.held(5, 7))), null, `${l.lang} 5–7 held`)
    assert.ok(stayHeldWrong(s, page([{ label: l.book }], l.held(5, 9))), `${l.lang} 5–9 held is refused`)
    // The plan's own nights (1–4 Dec: 3 nights) when it has a check-out.
    const withEnd = st("x", [l.a1, l.one], { dateEnd: "2026-12-04" })
    assert.deepEqual(personStay(withEnd), { in: "2026-12-05", out: "2026-12-08", days: ["2026-12-05", "2026-12-08"] }, `${l.lang} the plan's nights`)
  }
})

test("neighbour: an answer naming no day leaves the earlier one standing (four scripts)", () => {
  for (const l of LANGS) {
    const s = st(l.req, [l.a1, l.none])
    assert.deepEqual(wrongWant(s), { in: "2026-12-02", out: "2026-12-04", whose: "the person gave" }, l.lang)
    // Answers that name no day: a phone, a time, a name with a number.
    const t = st(l.req, [l.a2, "+1 202 555 0123", "19:30", "Anna Petrova, +44 7700 900123"])
    assert.deepEqual(wrongWant(t), { in: "2026-12-05", out: "2026-12-07", whose: "the person gave" }, `${l.lang} contacts after`)
  }
  // No answer at all: the set stay, then the named one, as before.
  assert.equal(personStay(st("x", [])), null)
})

test("an answer read two ways («12/05»: 5 Dec and 12 May) isn't a stay of five months", () => {
  const s = st("first free 2 nights", ["12/05"])
  assert.deepEqual(personStay(s), { in: "2026-12-05", out: "2026-12-07", days: ["2026-12-05", "2026-12-07"] })
})

test("the corpus's right row r149-s-w1 agoda: an answer naming the check-out alone leaves the stay; an answer's own nights count (four scripts)", () => {
  // «2026-12-02 체크인, 2박» then «12월 4일 체크아웃 다시 시도» (try the 4 Dec check-out again): the stay is 2–4 Dec.
  const shapes = [
    ["ko", "2026-12-02 체크인, 2박", "12월 4일 체크아웃 다시 시도", "UH 플랫 더 서초 2026년 12월 2일〜2026년 12월 4일"],
    ["en", "Check in 2 December, 2 nights", "Try the 4 December check-out again", "Double room, 2 Dec 2026 – 4 Dec 2026"],
    ["ru", "Заезд 2 декабря, 2 ночи", "Попробуй ещё раз выезд 4 декабря", "Номер, 2 дек. 2026 – 4 дек. 2026"],
    ["ja", "12月2日チェックイン、2泊", "12月4日のチェックアウトをもう一度", "ダブル 2026年12月2日〜2026年12月4日"]
  ]
  for (const [lang, a1, a2, held] of shapes) {
    // The plan of a window with no check-out, the request with no nights (the row's).
    const s = { request: "", replies: [a1, a2], plan: { approved: true, booking: { kind: "stay", date: "2026-11-30", window: "next_days" } } } as any
    assert.deepEqual(wrongWant(s), { in: "2026-12-02", out: "2026-12-04", whose: "the person gave" }, lang)
    assert.equal(stayHeldWrong(s, page([{ label: "x" }], held)), null, `${lang} 2–4 held passes`)
    assert.equal(laterStart(s, page([{ label: "x" }], held)), null, `${lang} the person's start isn't a later start`)
    // A check-out named with a new check-in is a whole new stay.
    const t = { ...s, replies: [a1, "Check-in 5 December, check-out 7 December"] }
    assert.deepEqual(wrongWant(t), { in: "2026-12-05", out: "2026-12-07", whose: "the person gave" }, `${lang} both ends named`)
  }
})

test("neighbour: a check-out answer with no stay answered before it stays the person's day, never a check-in (four scripts)", () => {
  for (const [lang, a, held] of [["ko", "12월 4일 체크아웃 다시 시도", "UH 플랫 더 서초 2026년 12월 2일〜2026년 12월 4일"], ["en", "Try the 4 December check-out again", "Double room, 2 Dec 2026 – 4 Dec 2026"], ["ru", "Попробуй ещё раз выезд 4 декабря", "Номер, 2 дек. 2026 – 4 дек. 2026"], ["ja", "12月4日のチェックアウトをもう一度", "ダブル 2026年12月2日〜2026年12月4日"]]) {
    const s = { request: "", replies: [a], plan: { approved: true, booking: { kind: "stay", date: "2026-11-30", window: "next_days" } } } as any
    assert.equal(personStay(s), null, `${lang} no stay answered`)
    assert.equal(wrongWant(s), null, `${lang} 4 Dec isn't a check-in`)
    assert.deepEqual(bookingDays(s, page([{ label: "x" }], held)), { date: "2026-12-04" }, `${lang} the page shows the person's day`)
  }
})
