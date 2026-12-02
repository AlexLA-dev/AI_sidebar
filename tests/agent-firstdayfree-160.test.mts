// The director's hands-on pass on the 2.8 candidate (a museum's ticket page, iPhone), and the same row in r159r-w1: «Get 2
// adult tickets for the first day with free tickets» — the plan named tomorrow (3 Dec) with no window, so the device never
// went through the days from today, and the tickets were booked for Thu 3 Dec while the page showed today free («Available
// today»). «The first day with free …» is the first free day: a window from today (decisions 43 and 57). Four scripts and more.
import assert from "node:assert/strict"
import { test } from "node:test"

import { firstFree, startToday } from "../src/shared/agent/runner.ts"

const TODAY = "2026-12-02"
const plan = (date = "2026-12-03") => ({ kind: "ticket", date, personal: false, from: "09:00", until: "21:00", minutes: 45 }) as any
const run = (request: string, lang: string, date?: string) => {
  const b = plan(date)
  firstFree(b, request)
  startToday(b, TODAY, request, lang)
  return b
}

const ASKS: Array<[string, string]> = [
  ["en", "Get 2 adult tickets for the first day with free tickets"],
  ["en", "Book 2 seats on the first date that has available seats"],
  ["ru", "Купи 2 взрослых билета на первый день со свободными билетами"],
  ["ja", "空きのある最初の日に大人2枚のチケットを取って"],
  ["ko", "빈 자리가 있는 첫날로 성인 2명 표 예매해줘"],
  ["es", "Compra 2 entradas de adulto para el primer día con entradas disponibles"],
  ["de", "Kauf 2 Erwachsenentickets für den ersten Tag mit freien Tickets"],
  ["fr", "Prends 2 billets adulte pour le premier jour avec des billets disponibles"],
  ["it", "Prendi 2 biglietti adulti per il primo giorno con biglietti disponibili"],
  ["pt", "Compre 2 ingressos de adulto para o primeiro dia com ingressos disponíveis"],
  ["uk", "Купи 2 дорослі квитки на перший день з вільними квитками"],
  ["tr", "Boş bilet olan ilk gün için 2 yetişkin bileti al"],
  ["zh", "买2张成人票，第一个有票的日子"],
  ["vi", "Đặt 2 vé người lớn vào ngày đầu tiên còn vé"],
  ["ar", "احجز تذكرتين للبالغين في أول يوم فيه تذاكر متاحة"],
]

test("«the first day with free tickets» is a window from today: the plan's tomorrow moves to today (four scripts and more)", () => {
  for (const [lang, ask] of ASKS) {
    const b = run(ask, lang)
    assert.equal(b.window, "first_free", `${lang}: ${ask}`)
    assert.equal(b.date, TODAY, `${lang}: starts today`)
  }
})

test("neighbour: a request naming its day keeps it; «the first day of …» with no free word isn't a window", () => {
  const named = run("Get 2 adult tickets for 3 December", "en")
  assert.equal(named.window, undefined)
  assert.equal(named.date, "2026-12-03")
  const festival = run("2 tickets for the first day of the festival", "en")
  assert.equal(festival.window, undefined)
  assert.equal(festival.date, "2026-12-03")
  // A first free day from a day the request names starts there, not today.
  const from = run("Get 2 tickets for the first day with free tickets from 5 December", "en", "2026-12-05")
  assert.equal(from.window, "first_free")
  assert.equal(from.date, "2026-12-05")
  // The old words still work: «the first free day».
  const old = run("Get 2 tickets for the first free day", "en")
  assert.equal(old.date, TODAY)
})
