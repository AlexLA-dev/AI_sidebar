// The director after r155e-dates (ar dates-range and dates-rsearch, both right on 154a): the request «احجز غرفة لشخصين بالغين
// من 4 إلى 6 ديسمبر 2026» was read as 6 Dec alone — the range's «إلى» wasn't a joiner — so firstFree took «من» + one day as
// «from a day», made the plan a first_free window without its end, and decision 57 (a) started that window today, the
// stand's 20 Nov: set_dates set 20 Nov and the device refused the page's right 4–6 Dec as «not Fri, 20 Nov». Now:
// (a) a request's day words are read in all 15 languages — Arabic «إلى»/«الى»/«حتى»/«و», Arabic-Indic digits, the Levantine
//     month names, Vietnamese «từ ngày 4 đến ngày 6 tháng 12»;
// (b) 57 (a) starts a window today only when the request names no day at all; a named range or day is never moved.
// Four scripts for the two shapes.
import assert from "node:assert/strict"
import { test } from "node:test"

import { daysInText } from "../src/shared/agent/dates.ts"
import { firstFree, nightsIn, startToday } from "../src/shared/agent/runner.ts"
import { windowOf, type PlanBooking } from "../src/shared/agent/taskplan.ts"

const TODAY = "2026-11-20"
const RANGE = ["2026-12-04", "2026-12-06"]

// A range of 4–6 December 2026, as people write it in the 15 languages.
const R15: Record<string, string> = {
  en: "Book a room for 2 adults from 4 to 6 December 2026.",
  de: "Buche ein Zimmer für 2 Erwachsene vom 4. bis 6. Dezember 2026.",
  fr: "Réserve une chambre pour 2 adultes du 4 au 6 décembre 2026.",
  es: "Reserva una habitación para 2 adultos del 4 al 6 de diciembre de 2026.",
  it: "Prenota una camera per 2 adulti dal 4 al 6 dicembre 2026.",
  pt: "Reserve um quarto para 2 adultos de 4 a 6 de dezembro de 2026.",
  ru: "Забронируй номер для 2 взрослых с 4 по 6 декабря 2026.",
  uk: "Забронюй номер для 2 дорослих з 4 до 6 грудня 2026.",
  tr: "2 yetişkin için 4-6 Aralık 2026 tarihleri arasında oda ayırt.",
  ja: "2026年12月4日から6日まで大人2名で部屋を予約して。",
  ko: "2026년 12월 4일부터 6일까지 성인 2명으로 방을 예약해 줘.",
  "zh-Hans": "预订2026年12月4日至6日的房间，2位成人。",
  "zh-Hant": "預訂2026年12月4日到6日的房間，2位成人。",
  vi: "Đặt phòng cho 2 người lớn từ ngày 4 đến ngày 6 tháng 12 năm 2026.",
  ar: "احجز غرفة لشخصين بالغين من 4 إلى 6 ديسمبر 2026."
}

test("r155e-dates (a): a range of days is read whole in the 15 languages", () => {
  for (const [lang, text] of Object.entries(R15)) {
    const days = daysInText(text, "2026-12-04")
    for (const d of RANGE) assert.ok(days.includes(d), `${lang}: ${JSON.stringify(days)}`)
  }
})

test("r155e-dates (a): Arabic as it is written — Arabic-Indic digits, bidi marks, «الى», «حتى», «و», Levantine and Maghreb months; Vietnamese «tháng»", () => {
  for (const text of [
    "احجز غرفة من ٤ إلى ٦ ديسمبر ٢٠٢٦.",
    "احجز غرفة من ‏4 الى 6‏ ديسمبر 2026.",
    "احجز غرفة من 4 ديسمبر حتى 6 ديسمبر 2026.",
    "احجز غرفة من 4 إلى 6 كانون الأول 2026.",
    "احجز غرفة من 4 إلى 6 دجنبر 2026.",
    "Đặt phòng từ 4 đến 6 tháng 12 năm 2026.",
    "Đặt phòng từ 4 đến 6/12/2026."
  ]) {
    const days = daysInText(text, "2026-12-04")
    for (const d of RANGE) assert.ok(days.includes(d), `${text}: ${JSON.stringify(days)}`)
  }
  // «بين 1 و7 ديسمبر» — between 1 and 7 December.
  const w = daysInText("احجز طاولة لشخصين في أول وقت متاح بعد الساعة 18:00 بين 1 و7 ديسمبر 2026.", "2026-12-04")
  assert.ok(w.includes("2026-12-01") && w.includes("2026-12-07"), JSON.stringify(w))
  // Times and prices stay what they are.
  assert.deepEqual(daysInText("الساعة 18:30، السعر 120 €", "2026-12-04"), [])
})

// The two shapes, as the plan reaches the device: the model's named range, and the same range the model marked as a
// window. Four scripts.
const STAY = {
  en: "Book a room for 2 adults from 4 to 6 December 2026. Name Anna Petrova, phone +44 20 7946 0000.",
  ru: "Забронируй номер для 2 взрослых с 4 по 6 декабря 2026. Имя Анна Петрова, телефон +7 495 123-45-67.",
  ja: "2026年12月4日から6日まで大人2名で部屋を予約して。名前はアンナ・ペトロワ、電話 +81 3-1234-5678。",
  ar: "احجز غرفة لشخصين بالغين من 4 إلى 6 ديسمبر 2026. الاسم آنا بيتروفا، الهاتف +971 4 123 4567.",
  arDigits: "احجز غرفة لشخصين بالغين من ٤ إلى ٦ ديسمبر ٢٠٢٦. الاسم آنا بيتروفا، الهاتف +971 4 123 4567."
} as const

/** The device's own steps on the plan's booking (runner.ts, the plan's preparation): firstFree, 57 (a), the window. */
function prepare(b: PlanBooking, request: string, lang: string): PlanBooking {
  firstFree(b, request)
  startToday(b, TODAY, request, lang)
  Object.assign(b, windowOf(b, TODAY, 14, nightsIn(request), "Europe/Paris"))
  return b
}

test("r155e-dates (b), shape 1: the model's named range — kept 4–6 Dec, never a window from today (four scripts)", () => {
  for (const [key, request] of Object.entries(STAY)) {
    const lang = key.slice(0, 2)
    const b = prepare({ kind: "stay", date: "2026-12-04", dateEnd: "2026-12-06", personal: true, from: "09:00", until: "21:00", minutes: 0 } as unknown as PlanBooking, request, lang)
    assert.deepEqual([b.date, b.dateEnd, b.window ?? null], ["2026-12-04", "2026-12-06", null], key)
  }
})

test("r155e-dates (b), shape 2: the same range the plan marked as a window (first_free, next_days) — the named first day kept, never today (four scripts)", () => {
  for (const [key, request] of Object.entries(STAY)) {
    const lang = key.slice(0, 2)
    for (const window of ["first_free", "next_days", "this_month"]) {
      const b = { kind: "stay", date: "2026-12-04", dateEnd: "2026-12-06", window, windowDays: 14, personal: true, from: "09:00", until: "21:00", minutes: 0 } as unknown as PlanBooking
      startToday(b, TODAY, request, lang)
      assert.deepEqual([b.date, b.dateEnd], ["2026-12-04", "2026-12-06"], `${key} ${window}`)
    }
    // A request that names only a later day than the plan's own: still never today.
    const later = { kind: "stay", date: "2026-12-04", window: "first_free", personal: false, from: "09:00", until: "21:00", minutes: 0 } as unknown as PlanBooking
    startToday(later, TODAY, request.replace(/4/, "5").replace(/٤/, "٥"), lang)
    assert.equal(later.date, "2026-12-04", `${key} later day named`)
  }
})

test("r155e-dates (b): a window that names no day still starts today (57 (a) kept, four scripts)", () => {
  const W = {
    en: "Book a room for 2 adults, 2 nights, on the first free dates in the next two weeks.",
    ru: "Забронируй номер для 2 взрослых на 2 ночи на первые свободные даты в ближайшие две недели.",
    ja: "今後2週間で最初に空いている日程で大人2名、2泊の部屋を予約して。",
    ar: "احجز غرفة لشخصين بالغين لليلتين في أول تاريخ متاح خلال الأسبوعين القادمين."
  } as const
  for (const [lang, request] of Object.entries(W)) {
    const b = { kind: "stay", date: "2026-12-02", dateEnd: "2026-12-04", window: "next_days", windowDays: 14, personal: false, from: "09:00", until: "21:00", minutes: 0 } as unknown as PlanBooking
    startToday(b, TODAY, request, lang)
    assert.deepEqual([b.date, b.dateEnd], [TODAY, "2026-11-22"], lang)
  }
})
