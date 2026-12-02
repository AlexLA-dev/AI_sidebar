// The director's hands-on pass on the 2.8 candidate (a hotel's English page, iPhone): the model offered the choice «Check out
// 5 Dec instead»; the panel showed it as «Check Mon, Oct 5 Dec instead» — the «out» of «Check out», written with a space, is
// Portuguese October — and the device read the answer as a new check-in on 5 Dec (5–7 Dec, a stay nobody chose), since its
// stay-end words knew «check-out» and «checkout» only. A stay's start or end word with a space is that word: never a month,
// and an answer naming one day as the check-out leaves the stay set standing (decision 59 (i)). Four scripts each.
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"

import { daysAsIso, daysInText } from "../src/shared/agent/dates.ts"
import { personStay, stayHeldWrong, wrongWant } from "../src/shared/agent/runner.ts"
import type { PageMap } from "../src/shared/agent/types.ts"

const NEAR = "2026-12-02"
const page = (text: string) => ({ url: "https://hotels.example/en/reservation/x/", title: "", lang: "", forms: [], more: 0, part: 1, parts: 1, text, items: [{ id: "0", role: "button", label: "Book now" }] }) as unknown as PageMap
const st = (replies: string[], staySet?: { in: string; out: string }) => ({ request: "Book a room for 2 adults, 2 nights, the first free dates in the next two weeks", replies, ...(staySet ? { staySet, stay: staySet } : {}), plan: { approved: true, booking: { kind: "stay", date: NEAR, window: "next_days", dayLast: "2026-12-16" } } }) as any

// The check-out named with its day, in four scripts (Latin with the space form, Cyrillic, Japanese, Korean).
const SHAPES = [
  { lang: "en", out: "Check out 5 Dec instead", held: (a: number, b: number) => `Room, ${a} Dec 2026 – ${b} Dec 2026` },
  { lang: "ru", out: "Выезд 5 декабря", held: (a: number, b: number) => `Номер, ${a} дек. 2026 – ${b} дек. 2026` },
  { lang: "ja", out: "12月5日にチェックアウト", held: (a: number, b: number) => `ダブル 2026年12月${a}日〜2026年12月${b}日` },
  { lang: "ko", out: "12월 5일 체크아웃", held: (a: number, b: number) => `객실 2026년 12월 ${a}일〜2026년 12월 ${b}일` },
]

test("«Check out 5 Dec» is 5 December, never 5 October (the chip as shown, and the day as read)", () => {
  assert.equal(daysAsIso("Check out 5 Dec instead", NEAR), "Check out 2026-12-05 instead")
  assert.deepEqual(daysInText("Check out 5 Dec instead", NEAR), ["2026-12-05"])
  for (const s of ["Check out Dec 5", "check out 4 Dec", "Check in 5 Dec instead", "CHECK OUT 5 DEC"]) {
    assert.ok(!daysAsIso(s, NEAR).includes("-10-"), `${s}: shown as October`)
    assert.ok(daysInText(s, NEAR).every((d) => d.slice(5, 7) === "12"), `${s}: read as October`)
  }
  for (const l of SHAPES) assert.deepEqual(daysInText(l.out, NEAR), ["2026-12-05"], l.lang)
  // (The panel shows a choice through localWhen, which reads the days with daysAsIso: it is this reading.)
  const panel = readFileSync(new URL("../src/content/agent/AgentPanel.tsx", import.meta.url), "utf8")
  assert.match(panel, /onClick=\{\(\) => reply\("reply", \[c\]\)\}>\{localWhen\(c\)\}/)
})

test("neighbour: Portuguese «out» beside a day is still October; «Sold out» is no month either", () => {
  assert.deepEqual(daysInText("Chegada 5 out 2026", NEAR), ["2026-10-05"])
  assert.equal(daysAsIso("Chegada 5 out", NEAR), "Chegada 2026-10-05")
  assert.deepEqual(daysInText("Sold out 5 Dec", NEAR), ["2026-12-05"])
})

test("an answer naming the check-out alone leaves the stay set standing — never a new check-in on that day (four scripts)", () => {
  for (const l of SHAPES) {
    const s = st([l.out], { in: NEAR, out: "2026-12-04" })
    assert.equal(personStay(s), null, `${l.lang}: no new stay`)
    assert.deepEqual(wrongWant(s), { in: NEAR, out: "2026-12-04", whose: "set_dates set" }, `${l.lang} wrongWant`)
    // The page holding 5–7 Dec (the stay the old reading wanted) is refused; so is 2–5 (the person's nights aren't moved
    // by a check-out alone: the model asks again); 2–4 passes.
    assert.ok(stayHeldWrong(s, page(l.held(5, 7))), `${l.lang}: 5–7 refused`)
    assert.ok(stayHeldWrong(s, page(l.held(2, 5))), `${l.lang}: 2–5 refused`)
    assert.equal(stayHeldWrong(s, page(l.held(2, 4))), null, `${l.lang}: 2–4 passes`)
  }
})

test("neighbour: an answered stay, then «Check out 5 Dec»: the answered stay stands; «Check in 5 Dec» alone is a new check-in", () => {
  const s = st(["Check in 2 Dec, 2 nights", "Check out 5 Dec instead"])
  assert.deepEqual(wrongWant(s), { in: NEAR, out: "2026-12-04", whose: "the person gave" })
  const t = st(["Check in 5 Dec"])
  assert.deepEqual(wrongWant(t), { in: "2026-12-05", out: "2026-12-07", whose: "the person gave" })
  // Both ends named, with the space forms: a whole new stay.
  const u = st(["Check in 5 Dec, check out 8 Dec"])
  assert.deepEqual(wrongWant(u), { in: "2026-12-05", out: "2026-12-08", whose: "the person gave" })
})
