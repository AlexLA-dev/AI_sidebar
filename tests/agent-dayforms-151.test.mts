// Round 151's head, the director after r151i: the day check run over every saved frame of a booking's press on a row
// labelled right (rounds 149–150) — the forms real pages write their days in, read right: a range written with one month
// is two days («1–3 December», the person's own answer, had read as no day; «4 – 6 déc.» as the 6th alone); Korean
// «12월 1, 화» (agoda's details page); a booking engine's summary line «2 dic 2026 - 4 dic 2026» and its address's
// checkin=, read as what the page holds (the W rows of round 149: 43 (c) never saw the later start); a ticket's
// «Cancel for free until Mon, Nov 30» isn't a second booking day. Four scripts each.
import assert from "node:assert/strict"
import { test } from "node:test"

import { daysInText, heldDates } from "../src/shared/agent/dates.ts"
import { bookingDays, laterStart, textHoldsDay } from "../src/shared/agent/runner.ts"
import type { MapItem, PageMap } from "../src/shared/agent/types.ts"

const page = (items: Partial<MapItem>[], text = "", url = "https://stays.example/p") => ({ url, title: "", lang: "", forms: [], more: 0, part: 1, parts: 1, text, items: items.map((i, n) => ({ id: String(n), role: "button", label: "", ...i })) }) as unknown as PageMap
const ref = "2026-12-01"

test("a range written with one month is two days (four scripts and more)", () => {
  const two = ["2026-12-04", "2026-12-06"]
  for (const t of ["4–6 Dec", "Dec 4–6", "4-6 December 2026", "4 – 6 déc.", "4.–6. Dez.", "del 4 al 6 diciembre", "4–6 дек.", "с 4 по 6 декабря", "12월 4일–6일", "12月4日〜6日", "4 - 6 dic 2026"]) assert.deepEqual(daysInText(t, ref).sort(), two, t)
  // The person's own answer: «Book 1–3 December at …».
  assert.deepEqual(daysInText("Book 1–3 December at Gorgeous 3 bedroom apartment", ref).sort(), ["2026-12-01", "2026-12-03"])
  // Not a range: a descending pair, a time, a price, no month.
  for (const t of ["6–4 Dec", "10:00-12:00", "€4-6", "4–6", "Sleeps 2–4 guests"]) assert.ok(daysInText(t, ref).length < 2, t)
  // Korean month-day with its weekday, no «일».
  assert.deepEqual(daysInText("12월 1, 화\n12월 3, 목", ref).sort(), ["2026-12-01", "2026-12-03"])
})

test("the person's answer in a one-month range holds on a page showing those days (four scripts)", () => {
  const st = (reply: string) => ({ request: "x", replies: [reply], plan: { approved: true, booking: { kind: "stay", date: "2026-11-30", window: "next_days", dayLast: "2026-12-11" } } }) as any
  for (const [reply, label] of [["Book 1–3 December", "Select datesTue 1 Dec — Thu 3 Dec"], ["Reserva del 1 al 3 diciembre", "Fechas mar 1 dic — jue 3 dic"], ["Забронируй 1–3 дек.", "Даты вт, 1 дек. — чт, 3 дек."], ["12月1日〜3日で予約", "日程 12月1日(火) — 12月3日(木)"]]) {
    const map = page([{ label, value: "2026-12-01", type: "date" }, { label: "Check-out", value: "2026-12-03", type: "date" }])
    assert.deepEqual(bookingDays(st(reply), map), { date: "2026-12-01" }, reply)
  }
})

test("heldDates reads a booking engine's summary line and its address (four scripts); 43 (c) then sees a later start", () => {
  const lines = ["Marbella, 2 dic 2026 - 4 dic 2026 MXN 1,150", "Double room, 2 Dec 2026 – 4 Dec 2026", "Номер, 2 дек. 2026 – 4 дек. 2026", "ダブル 2026年12月2日〜2026年12月4日"]
  for (const l of lines) {
    const h = heldDates(page([{ label: "Confirmar" }], l), "2026-11-30")
    assert.deepEqual([h.start, h.end], ["2026-12-02", "2026-12-04"], l)
    const st = { request: "first free 2 nights", replies: [], plan: { approved: true, booking: { kind: "stay", date: "2026-11-30", window: "next_days" } } } as any
    assert.match(laterStart(st, page([{ label: "Confirmar" }], l)) ?? "", /starts Wed, 2 Dec 2026, later than the request's first day/, l)
  }
  const h = heldDates(page([{ label: "Confirmar" }], "", "https://hotels.example/es/reservation/x/?currency=mxn&checkin=2026-12-02&checkout=2026-12-04"), "2026-11-30")
  assert.deepEqual([h.start, h.end], ["2026-12-02", "2026-12-04"], "the address")
  // A promotion's range far apart, or two ranges, holds nothing.
  assert.equal(heldDates(page([], "Promo valid 20 Dec 2026 – 6 Feb 2027"), "2026-11-30").start, undefined)
})

test("a deadline's day isn't a second booking day: the summary line holds the asked day (four scripts)", () => {
  const pages: Array<[string, string, string]> = [
    ["Tuesday, December 1, 2026", "Cancel for free until Mon, Nov 30 11:59 PM (local time) for a full refund", "Wednesday, December 2, 2026"],
    ["Dienstag, 1. Dezember 2026", "Kostenlos stornierbar bis zum 30. Nov.", "Mittwoch, 2. Dezember 2026"],
    ["Вторник, 1 декабря 2026", "Бесплатная отмена до 30 нояб.", "Среда, 2 декабря 2026"],
    ["2026年12月1日(火)", "11月30日までキャンセル無料", "2026年12月2日(水)"]
  ]
  for (const [summary, deadline, other] of pages) {
    const map = page([{ role: "textbox", label: "Name", lock: "personal" }], `${summary}\n${deadline}`)
    assert.equal(textHoldsDay(map, "2026-12-01"), true, summary)
    // Another booking day named, not a deadline: nothing held.
    assert.equal(textHoldsDay(page([], `${summary}\n${other}`), "2026-12-01"), false, `${summary} two days`)
  }
})

test("an opener labelled with its start word and the whole stay holds both ends (four scripts)", () => {
  for (const label of ["Заезд · 4–6 дек.", "Check-in · 4–6 Dec", "체크인 · 12월 4일–6일", "チェックイン · 12月4日〜6日"]) {
    const h = heldDates(page([{ label }]), "2026-12-04")
    assert.deepEqual([h.start, h.end, h.endOpen], ["2026-12-04", "2026-12-06", undefined], label)
  }
  // One day under the start word stays the start alone.
  assert.deepEqual(heldDates(page([{ label: "Check-in, 4 Dec 2026" }, { label: "Check-out" }]), "2026-12-04").start, "2026-12-04")
})

test("a range end's or start's own word is never a month: «Check-out» isn't October (four scripts)", async () => {
  const { dayOf } = await import("../src/shared/agent/dates.ts")
  for (const [l, d] of [["Thursday, 3 December 2026, Check-out date", "2026-12-03"], ["Check-out, 4 dic 2026", "2026-12-04"], ["Выезд: 4 дек. 2026", "2026-12-04"], ["チェックアウト 2026年12月4日", "2026-12-04"], ["1 December 2026, Sold out", "2026-12-01"]]) assert.equal(dayOf(l, "2026-12-01"), d, l)
})
